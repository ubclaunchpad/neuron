type TermRef = { id: string };

type TermSelectionInput = {
  /** Term in the URL. Without one, the page follows the current term. */
  requestedId: string | null;
  /** Term of the class open in the aside. It wins over the URL. */
  classTermId: string | undefined;
  terms: TermRef[] | undefined;
  isFetchingTerms: boolean;
  currentTerm: TermRef | null | undefined;
  isFetchingCurrentTerm: boolean;
};

type TermSelection = {
  /** Null when there are no terms. */
  termId: string | null;
  /** What the URL should hold for this selection. */
  param: string | null;
};

export function isListed(terms: TermRef[] | undefined, id: string | null) {
  return !!id && !!terms?.some((term) => term.id === id);
}

/** The only place that decides which term the Classes page shows. Undefined
 * while the answer is still loading. */
export function selectTerm(
  input: TermSelectionInput,
): TermSelection | undefined {
  const { classTermId, terms } = input;
  const selection = selectWithoutClass(input);
  if (
    classTermId &&
    classTermId !== selection?.termId &&
    isListed(terms, classTermId)
  )
    return { termId: classTermId, param: classTermId };
  return selection;
}

function selectWithoutClass({
  requestedId,
  terms,
  isFetchingTerms,
  currentTerm,
  isFetchingCurrentTerm,
}: TermSelectionInput): TermSelection | undefined {
  if (!terms) return undefined;
  if (isListed(terms, requestedId))
    return { termId: requestedId, param: requestedId };

  const currentId = terms.find((term) => term.id === currentTerm?.id)?.id;
  // Cached terms can be deleted or out of date, so only settled queries prove a
  // term is missing. The current term can show meanwhile, as it corrects itself
  // after the refetch, but a fallback written to the URL would stick.
  const isSettling =
    isFetchingTerms || (terms.length > 0 && isFetchingCurrentTerm);
  if (isSettling && (requestedId || !currentId)) return undefined;

  const termId = currentId ?? terms[0]?.id ?? null;
  return { termId, param: requestedId ? termId : null };
}
