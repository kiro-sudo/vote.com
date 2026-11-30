// Defensive validators synchronized verbatim with firebase-blueprint.json

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidDocumentId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_PATTERN.test(id);
}

export function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function generateSafeId(prefix: string): string {
  const raw = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${raw}`.slice(0, 64);
}

export const MAX_CATEGORIES = 7;
export const MAX_CATEGORY_TOTAL_SELECTIONS = 7;

export function validateCategoriesInput(
  categories: Array<{
    id: string;
    nameEn: string;
    nameMy: string;
    requiredSelections: number;
    displayOrder: number;
  }>
): string | null {
  if (!Array.isArray(categories) || categories.length === 0) {
    return 'At least one voting category is required in category-based mode.';
  }
  if (categories.length > MAX_CATEGORIES) {
    return `A maximum of ${MAX_CATEGORIES} categories is allowed per election.`;
  }
  const seenIds = new Set<string>();
  let totalRequired = 0;
  for (const cat of categories) {
    if (!isValidDocumentId(cat.id) || seenIds.has(cat.id)) {
      return 'Each category must have a unique valid ID.';
    }
    seenIds.add(cat.id);
    if (!cat.nameEn.trim() || cat.nameEn.trim().length > 120) {
      return 'English category name must be between 1 and 120 characters.';
    }
    if (!cat.nameMy.trim() || cat.nameMy.trim().length > 240) {
      return 'Myanmar category name must be between 1 and 240 characters.';
    }
    if (!Number.isInteger(cat.requiredSelections) || cat.requiredSelections < 1 || cat.requiredSelections > MAX_CATEGORY_TOTAL_SELECTIONS) {
      return `Category required selections must be an integer between 1 and ${MAX_CATEGORY_TOTAL_SELECTIONS}.`;
    }
    if (!Number.isInteger(cat.displayOrder) || cat.displayOrder < 0 || cat.displayOrder > 1000) {
      return 'Category display order must be between 0 and 1000.';
    }
    totalRequired += cat.requiredSelections;
  }
  if (totalRequired < 1 || totalRequired > MAX_CATEGORY_TOTAL_SELECTIONS) {
    return `Total required selections across all categories must be between 1 and ${MAX_CATEGORY_TOTAL_SELECTIONS}.`;
  }
  return null;
}

export function validateElectionInput(input: {
  titleEn: string;
  titleMy: string;
  descriptionEn: string;
  descriptionMy: string;
  imageUrl: string;
  startAt: string;
  endAt: string;
  votingLimit: number;
  votingMode?: 'simple' | 'category';
  categories?: Array<{
    id: string;
    nameEn: string;
    nameMy: string;
    requiredSelections: number;
    displayOrder: number;
  }>;
}): string | null {
  if (!input.titleEn.trim() || input.titleEn.trim().length > 200) {
    return 'English election title must be between 1 and 200 characters.';
  }
  if (!input.titleMy.trim() || input.titleMy.trim().length > 400) {
    return 'Myanmar election title must be between 1 and 400 characters.';
  }
  if (input.descriptionEn.length > 3000 || input.descriptionMy.length > 5000) {
    return 'Election description exceeds allowed maximum length.';
  }
  if (input.imageUrl.length > 180000) {
    return 'Election image exceeds size limit.';
  }
  if (input.startAt.length < 10 || input.endAt.length < 10) {
    return 'Start and end date/time are required.';
  }
  if (new Date(input.endAt).getTime() <= new Date(input.startAt).getTime()) {
    return 'End date/time must be after start date/time.';
  }
  if (input.votingMode === 'category') {
    const catErr = validateCategoriesInput(input.categories ?? []);
    if (catErr) return catErr;
    const sum = (input.categories ?? []).reduce((acc, c) => acc + c.requiredSelections, 0);
    if (input.votingLimit !== sum) {
      return 'Total voting limit must equal the sum of all category requirements.';
    }
  } else {
    if (!Number.isInteger(input.votingLimit) || input.votingLimit < 1 || input.votingLimit > 50) {
      return 'Voting limit must be an integer between 1 and 50.';
    }
  }
  return null;
}

export function validateCandidateInput(input: {
  nameEn: string;
  nameMy: string;
  descriptionEn: string;
  descriptionMy: string;
  photoUrl: string;
  displayOrder: number;
  categoryId?: string;
  requireCategory?: boolean;
}): string | null {
  if (!input.nameEn.trim() || input.nameEn.trim().length > 160) {
    return 'English candidate name must be between 1 and 160 characters.';
  }
  if (!input.nameMy.trim() || input.nameMy.trim().length > 320) {
    return 'Myanmar candidate name must be between 1 and 320 characters.';
  }
  if (input.descriptionEn.length > 2000 || input.descriptionMy.length > 4000) {
    return 'Candidate description exceeds maximum length.';
  }
  if (input.photoUrl.length > 180000) {
    return 'Candidate photo exceeds size limit.';
  }
  if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 1000) {
    return 'Display order must be between 0 and 1000.';
  }
  if (input.requireCategory) {
    if (!input.categoryId || !isValidDocumentId(input.categoryId)) {
      return 'A valid voting category is required for this candidate.';
    }
  } else if (input.categoryId !== undefined && input.categoryId !== '' && !isValidDocumentId(input.categoryId)) {
    return 'Invalid category identifier.';
  }
  return null;
}

export function sanitizeImageUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('data:image/webp;base64,') || trimmed.startsWith('data:image/jpeg;base64,') || trimmed.startsWith('data:image/png;base64,')) {
    return trimmed;
  }
  return '';
}
