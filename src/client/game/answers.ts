/** Every answer position has a letter and a colour, the same on all screens. */
export const ANSWER_LETTERS = ["A", "B", "C", "D"] as const;
export const answerClass = (index: number) => `answer answer-${index}`;
