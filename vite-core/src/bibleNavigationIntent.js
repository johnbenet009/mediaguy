const navigationPattern = /\b(?:(?:go|move|turn)\s+(?:back\s+)?(?:to|on\s+to)\s+)?(?:the\s+)?(next|previous|prev|prior|last)\s+(verse|chapter)\b/gi;

export const findBibleNavigationIntents = text => {
  const intents = [];
  navigationPattern.lastIndex = 0;
  for (const match of text.matchAll(navigationPattern)) {
    const direction = ['previous', 'prev', 'prior', 'last'].includes(match[1].toLowerCase()) ? -1 : 1;
    intents.push({
      direction,
      unit: match[2].toLowerCase(),
      startIndex: match.index,
      endIndex: match.index + match[0].length,
    });
  }
  return intents;
};
