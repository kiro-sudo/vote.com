import { onCall, HttpsError } from "firebase-functions/v2/https";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "crypto";

initializeApp();

const DATABASE_ID = "ai-studio-de05685f-bb20-4649-9f20-480316194914";
const db = getFirestore(DATABASE_ID);

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Server-authoritative Secret Ballot Submission Cloud Function.
 * Enforces Simple Voting and Category-Based Voting rules inside an atomic transaction
 * while strictly separating voter participation records from anonymous ballots.
 */
export const castSecretBallot = onCall({ region: "europe-west2" }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Authentication is required to vote.");
  }
  if (!request.auth.token.email_verified) {
    throw new HttpsError("failed-precondition", "Verified email is required before voting.");
  }

  const uid = request.auth.uid;
  const { electionId, candidateId, selections } = request.data as {
    electionId?: string;
    candidateId?: string;
    selections?: Record<string, string[]>;
  };

  if (!electionId || typeof electionId !== "string" || !ID_RE.test(electionId)) {
    throw new HttpsError("invalid-argument", "Invalid electionId.");
  }

  const userRef = db.collection("users").doc(uid);
  const electionRef = db.collection("elections").doc(electionId);
  const eligibleRef = electionRef.collection("eligibleVoters").doc(uid);
  const participationRef = electionRef.collection("participations").doc(uid);
  const ballotId = randomUUID();
  const ballotRef = electionRef.collection("ballots").doc(ballotId);

  await db.runTransaction(async (tx) => {
    const [userSnap, electionSnap, eligSnap, partSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(electionRef),
      tx.get(eligibleRef),
      tx.get(participationRef),
    ]);

    if (!userSnap.exists || userSnap.data()?.status !== "active" || userSnap.data()?.emailVerified !== true) {
      throw new HttpsError("permission-denied", "Verified active voter account is required.");
    }
    if (!electionSnap.exists) {
      throw new HttpsError("not-found", "Election not found.");
    }

    const election = electionSnap.data()!;
    if (!election.isPublished || election.status !== "active") {
      throw new HttpsError("failed-precondition", "Election is not currently accepting votes.");
    }

    if (election.eligibilityMode === "restricted") {
      if (!eligSnap.exists || eligSnap.data()?.eligible !== true) {
        throw new HttpsError("permission-denied", "You are not on the eligible voter list for this election.");
      }
    } else if (eligSnap.exists && eligSnap.data()?.eligible === false) {
      throw new HttpsError("permission-denied", "Your eligibility for this election has been revoked.");
    }

    const votingMode = election.votingMode === "category" ? "category" : "simple";
    const now = FieldValue.serverTimestamp();

    if (votingMode === "category") {
      if (partSnap.exists) {
        throw new HttpsError("resource-exhausted", "You have already submitted your ballot for this election.");
      }
      if (!selections || typeof selections !== "object" || Array.isArray(selections)) {
        throw new HttpsError("invalid-argument", "Category selections are required for this election.");
      }

      const categoriesSnap = await tx.get(electionRef.collection("categories"));
      if (categoriesSnap.empty) {
        throw new HttpsError("failed-precondition", "No voting categories configured for this election.");
      }

      const categoryMap = new Map<string, { nameEn: string; requiredSelections: number }>();
      let expectedTotal = 0;
      for (const docSnap of categoriesSnap.docs) {
        const cData = docSnap.data();
        const reqCount = Number(cData.requiredSelections) || 0;
        if (reqCount < 1) {
          throw new HttpsError("failed-precondition", "Invalid category requirement configuration.");
        }
        categoryMap.set(docSnap.id, {
          nameEn: String(cData.nameEn || docSnap.id),
          requiredSelections: reqCount,
        });
        expectedTotal += reqCount;
      }

      const electionLimit = Number(election.votingLimit) || 0;
      if (expectedTotal !== electionLimit) {
        throw new HttpsError("failed-precondition", "Election voting limit does not match category requirements.");
      }

      // Reject unknown or missing categories
      const incomingCatKeys = Object.keys(selections);
      for (const key of incomingCatKeys) {
        if (!categoryMap.has(key)) {
          throw new HttpsError("invalid-argument", `Invalid category: ${key}`);
        }
      }

      const normalizedSelections: Record<string, string[]> = {};
      const allCandidateIds: string[] = [];
      const seenCandidates = new Set<string>();
      const categoryCounts: Record<string, number> = {};

      for (const [catId, catMeta] of categoryMap.entries()) {
        const list = selections[catId];
        if (!Array.isArray(list)) {
          throw new HttpsError(
            "invalid-argument",
            `You must select ${catMeta.requiredSelections} ${catMeta.nameEn} candidate(s) before submitting.`
          );
        }
        if (list.length !== catMeta.requiredSelections) {
          throw new HttpsError(
            "invalid-argument",
            list.length < catMeta.requiredSelections
              ? `You must select ${catMeta.requiredSelections} ${catMeta.nameEn} candidate(s) before submitting your vote.`
              : `You cannot select more than ${catMeta.requiredSelections} candidate(s) in ${catMeta.nameEn}.`
          );
        }

        const cleanList: string[] = [];
        for (const cid of list) {
          if (typeof cid !== "string" || !ID_RE.test(cid)) {
            throw new HttpsError("invalid-argument", "Invalid candidate ID in selection.");
          }
          if (seenCandidates.has(cid)) {
            throw new HttpsError("invalid-argument", "Duplicate candidate selection is not allowed.");
          }
          seenCandidates.add(cid);
          cleanList.push(cid);
          allCandidateIds.push(cid);
        }
        normalizedSelections[catId] = cleanList;
        categoryCounts[catId] = cleanList.length;
      }

      // Verify every candidate belongs to this election and the exact assigned category
      const candidateRefs = allCandidateIds.map((cid) => electionRef.collection("candidates").doc(cid));
      const tallyRefs = allCandidateIds.map((cid) => electionRef.collection("tallies").doc(cid));
      const [candidateSnaps, tallySnaps] = await Promise.all([
        Promise.all(candidateRefs.map((ref) => tx.get(ref))),
        Promise.all(tallyRefs.map((ref) => tx.get(ref))),
      ]);

      for (const [catId, list] of Object.entries(normalizedSelections)) {
        for (const cid of list) {
          const idx = allCandidateIds.indexOf(cid);
          const cSnap = candidateSnaps[idx];
          if (!cSnap.exists) {
            throw new HttpsError("not-found", "Selected candidate was not found in this election.");
          }
          if (cSnap.data()?.categoryId !== catId) {
            throw new HttpsError(
              "invalid-argument",
              "Selected candidate does not belong to the specified voting category."
            );
          }
        }
      }

      // 1. Participation record (counts only, zero candidate IDs)
      tx.set(participationRef, {
        userId: uid,
        electionId,
        voteCount: expectedTotal,
        categoryCounts,
        updatedAt: now,
      });

      // 2. Anonymous ballot record (zero voter IDs)
      tx.set(ballotRef, {
        ballotId,
        electionId,
        votingMode: "category",
        selections: normalizedSelections,
        allCandidateIds,
        castAt: now,
      });

      // 3. Aggregate candidate tallies
      for (let i = 0; i < allCandidateIds.length; i++) {
        const cid = allCandidateIds[i];
        const tRef = tallyRefs[i];
        const tSnap = tallySnaps[i];
        if (tSnap.exists) {
          tx.update(tRef, {
            voteCount: FieldValue.increment(1),
            lastBallotId: ballotId,
            updatedAt: now,
          });
        } else {
          tx.set(tRef, {
            candidateId: cid,
            electionId,
            voteCount: 1,
            lastBallotId: ballotId,
            updatedAt: now,
          });
        }
      }

      // 4. Aggregate election total
      tx.update(electionRef, {
        totalVotes: FieldValue.increment(expectedTotal),
        updatedAt: now,
      });

      return;
    }

    // Simple Voting Mode (preserved untouched)
    if (!candidateId || typeof candidateId !== "string" || !ID_RE.test(candidateId)) {
      throw new HttpsError("invalid-argument", "Invalid candidateId.");
    }

    const candidateRef = electionRef.collection("candidates").doc(candidateId);
    const tallyRef = electionRef.collection("tallies").doc(candidateId);
    const [candidateSnap, tallySnap] = await Promise.all([
      tx.get(candidateRef),
      tx.get(tallyRef),
    ]);

    if (!candidateSnap.exists) {
      throw new HttpsError("not-found", "Candidate not found in this election.");
    }

    const currentVotes = partSnap.exists ? (partSnap.data()?.voteCount as number) || 0 : 0;
    const votingLimit = (election.votingLimit as number) || 1;
    if (currentVotes >= votingLimit) {
      throw new HttpsError("resource-exhausted", "Voting limit reached for this election.");
    }

    if (partSnap.exists) {
      tx.update(participationRef, {
        voteCount: currentVotes + 1,
        updatedAt: now,
      });
    } else {
      tx.set(participationRef, {
        userId: uid,
        electionId,
        voteCount: 1,
        updatedAt: now,
      });
    }

    tx.set(ballotRef, {
      ballotId,
      electionId,
      candidateId,
      castAt: now,
    });

    if (tallySnap.exists) {
      tx.update(tallyRef, {
        voteCount: FieldValue.increment(1),
        updatedAt: now,
      });
    } else {
      tx.set(tallyRef, {
        candidateId,
        electionId,
        voteCount: 1,
        updatedAt: now,
      });
    }

    tx.update(electionRef, {
      totalVotes: FieldValue.increment(1),
      updatedAt: now,
    });
  });

  return { status: "submitted" };
});
