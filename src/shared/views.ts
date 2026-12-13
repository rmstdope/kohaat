/**
 * What each screen shows. After every change the server sends the host and
 * each player their complete current view, so a reconnecting client needs no
 * history to catch up.
 */

export interface PlayerSummary {
  id: string;
  nickname: string;
  connected: boolean;
}

export interface Standing {
  playerId: string;
  nickname: string;
  score: number;
  /** 1 is the leader. Ranks are unique: ties are broken, never shared. */
  rank: number;
}

export interface QuestionView {
  /** Zero-based position in the quiz. */
  index: number;
  count: number;
  text: string;
  imageId?: string;
  timeLimitSeconds: number;
}

export type HostView =
  | { phase: "lobby"; quizTitle: string; questionCount: number; players: PlayerSummary[] }
  | { phase: "intro"; question: QuestionView; remainingMs: number }
  | {
      phase: "answering";
      question: QuestionView;
      answers: string[];
      remainingMs: number;
      answeredCount: number;
      playerCount: number;
    }
  | {
      phase: "reveal";
      question: QuestionView;
      answers: string[];
      correctIndex: number;
      /** Number of players who chose each answer. */
      distribution: number[];
      isLastQuestion: boolean;
    }
  | { phase: "scoreboard"; question: QuestionView; standings: Standing[] }
  | { phase: "podium"; quizTitle: string; standings: Standing[]; playerCount: number };

interface PlayerBase {
  nickname: string;
  score: number;
}

export type PlayerView = PlayerBase &
  (
    | { phase: "lobby"; quizTitle: string }
    | { phase: "intro"; question: QuestionView; remainingMs: number }
    | {
        phase: "answering";
        question: QuestionView;
        answers: string[];
        remainingMs: number;
        chosenIndex?: number;
      }
    | {
        phase: "reveal";
        question: QuestionView;
        answers: string[];
        correctIndex: number;
        chosenIndex?: number;
        correct: boolean;
        pointsEarned: number;
        rank: number;
        playerCount: number;
      }
    | { phase: "scoreboard"; rank: number; playerCount: number }
    | { phase: "podium"; rank: number; playerCount: number }
  );
