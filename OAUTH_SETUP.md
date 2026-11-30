# Vote.com — Firebase Authentication & Google OAuth Setup Guide

This guide documents the exact Google OAuth Consent Screen and Firebase Authentication settings required for Vote.com. Automated code cannot access your private Firebase Console or Google Cloud Console settings; complete the manual steps below in your project (`intricate-artwork-r53sn`) before testing live Google Sign-In.

## 1. Official Brand & App Details

- **Application Name**: `Vote.com`
- **Official App Logo**: `public/votecom-logo.jpg` (Navy & Royal Blue ballot checkmark emblem)
- **Application Description**: `Vote.com is a bilingual online voting platform using secure authentication to verify voter eligibility while keeping individual ballot selections private.`
- **User Support Email**: `zzue8102002@gmail.com` (or set `NEXT_PUBLIC_SUPPORT_EMAIL` in deployment environment variables)
- **Developer Contact Information**: `zzue8102002@gmail.com`

## 2. Public URLs for Google OAuth Verification

Use your deployed HTTPS production origin (or preview origin during staging):

- **Application Homepage**: `/`
- **About Us**: `/about`
- **Privacy Policy URL**: `/privacy`
- **Terms of Service URL**: `/terms`
- **How Voting Privacy Works**: `/voting-privacy`
- **Contact & Support**: `/contact`

Preview URLs in this environment:
- Dev: `https://ais-dev-wfywrmowxwemxi2vltsn2i-717435094957.europe-west2.run.app`
- Shared: `https://ais-pre-wfywrmowxwemxi2vltsn2i-717435094957.europe-west2.run.app`

## 3. Authorized Scopes (Minimum Non-Sensitive Only)

Vote.com uses default Firebase `GoogleAuthProvider` authentication requesting **only**:
- `openid`
- `email`
- `profile`

No Gmail, Google Drive, Contacts, Calendar, or sensitive/restricted Google API scopes are requested or used.

## 4. Manual Steps in Firebase Console (`intricate-artwork-r53sn`)

1. Open **Firebase Console** -> select project **`intricate-artwork-r53sn`**.
2. Go to **Authentication -> Sign-in method**:
   - Enable **Email/Password** (leave Email link passwordless disabled unless needed).
   - Enable **Google** provider and set Project support email to `zzue8102002@gmail.com`.
   - Ensure **Phone** provider remains **Disabled**.
3. Go to **Authentication -> Settings -> User account linking**:
   - Confirm **"One account per email address"** is selected (prevents duplicate accounts for the same email across Google Sign-In and Email/Password).
4. Go to **Authentication -> Settings -> Authorized domains**:
   - Ensure `localhost`, `intricate-artwork-r53sn.firebaseapp.com`, your AI Studio preview domain (`ais-dev-wfywrmowxwemxi2vltsn2i-717435094957.europe-west2.run.app`, `ais-pre-wfywrmowxwemxi2vltsn2i-717435094957.europe-west2.run.app`), and your final custom domain (when deployed) are listed.

## 5. Manual Steps in Google Cloud Console (`intricate-artwork-r53sn`)

1. Open **Google Cloud Console** -> **APIs & Services -> OAuth consent screen** (Google Auth Platform).
2. Configure **Branding / App information**:
   - App name: `Vote.com`
   - User support email: `zzue8102002@gmail.com`
   - App logo: Upload `public/votecom-logo.jpg`
   - App domain links: Homepage, `/privacy`, `/terms`
   - Authorized domains: your custom domain (and `firebaseapp.com` if required)
   - Developer contact email: `zzue8102002@gmail.com`
3. Under **Audience / Publishing status**:
   - While testing, add tester Google accounts or publish to **In production** once your public domain and branding links are verified.
