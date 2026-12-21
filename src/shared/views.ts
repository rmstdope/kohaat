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

/** Where someone stands. */
export interface Place {
  /** 1 is the leader. */
  rank: number;
  /** Whether others hold the same rank, which happens only when speed does not count. */
  shared: boolean;
}

/** One line of the scoreboard or the winners: everyone on one place. */
export interface Standing {
  rank: number;
  score: number;
  /** In the order they joined; more than one only for a shared place. */
  players: { playerId: string; nickname: string }[];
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
      /** What moving on leads to. */
      next: "scoreboard" | "question" | "podium";
      /** How long this screen waits before moving on; absent when it waits for the creator. */
      waitSeconds?: number;
    }
  | { phase: "scoreboard"; question: QuestionView; standings: Standing[]; waitSeconds?: number }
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
        /** Absent, with `shared`, when the standings are saved for the end. */
        rank?: number;
        shared?: boolean;
        playerCount: number;
      }
    | ({ phase: "scoreboard"; playerCount: number } & Place)
    | ({ phase: "podium"; playerCount: number } & Place)
  );
