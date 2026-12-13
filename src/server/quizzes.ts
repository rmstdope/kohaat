import type { Database } from "bun:sqlite";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { User } from "../shared/api";
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  MAX_IMAGE_BYTES,
  type Question,
  type Quiz,
  type QuizExport,
  type QuizInput,
  type QuizSummary,
  isImageId,
  validateQuiz,
} from "../shared/quiz";
import { HttpError } from "./http";

/** Unreferenced images younger than this are kept: an editor may not have saved yet. */
const IMAGE_GRACE_MS = 24 * 60 * 60 * 1000;

interface QuizRow {
  id: number;
  owner_id: number | null;
  owner_name: string | null;
  title: string;
  description: string;
  questions: string;
  updated_at: string;
}

const SELECT = `SELECT quizzes.*, users.username AS owner_name
                FROM quizzes LEFT JOIN users ON users.id = quizzes.owner_id`;

const isJpeg = (bytes: Uint8Array) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Quizzes and their images. Everyone logged in may read; owner and admin may change. */
export class Quizzes {
  private readonly imageDir: string;

  constructor(
    private readonly db: Database,
    dataDir: string,
  ) {
    this.imageDir = join(dataDir, "images");
    mkdirSync(this.imageDir, { recursive: true });
  }

  list(user: User): QuizSummary[] {
    const rows = this.db.query(`${SELECT} ORDER BY quizzes.title COLLATE NOCASE`).all() as QuizRow[];
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      questionCount: (JSON.parse(row.questions) as Question[]).length,
      ownerName: row.owner_name,
      canEdit: canEdit(row, user),
      updatedAt: row.updated_at,
    }));
  }

  get(id: number, user: User): Quiz {
    const row = this.row(id);
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      questions: JSON.parse(row.questions) as Question[],
      ownerName: row.owner_name,
      canEdit: canEdit(row, user),
      updatedAt: row.updated_at,
    };
  }

  create(input: unknown, user: User): Quiz {
    const quiz = this.validated(input);
    const { id } = this.db
      .query("INSERT INTO quizzes (owner_id, title, description, questions) VALUES (?, ?, ?, ?) RETURNING id")
      .get(user.id, quiz.title, quiz.description, JSON.stringify(quiz.questions)) as { id: number };
    return this.get(id, user);
  }

  update(id: number, input: unknown, user: User): Quiz {
    this.requireEditable(id, user);
    const quiz = this.validated(input);
    this.db
      .query("UPDATE quizzes SET title = ?, description = ?, questions = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(quiz.title, quiz.description, JSON.stringify(quiz.questions), id);
    return this.get(id, user);
  }

  delete(id: number, user: User): void {
    this.requireEditable(id, user);
    this.db.query("DELETE FROM quizzes WHERE id = ?").run(id);
  }

  // Images

  /** Stores a JPEG and returns its id. */
  async saveImage(bytes: Uint8Array): Promise<string> {
    if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, "image-too-large");
    if (!isJpeg(bytes)) throw new HttpError(400, "image-invalid");
    const id = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex");
    await Bun.write(this.imagePath(id), bytes);
    return id;
  }

  /** The stored image file, or undefined when the id is malformed or unknown. */
  async image(id: string): Promise<Blob | undefined> {
    if (!isImageId(id)) return undefined;
    const file = Bun.file(this.imagePath(id));
    return (await file.exists()) ? file : undefined;
  }

  /**
   * Deletes images no quiz refers to. Only called at startup: no game is
   * running then, so an image shown by a game in progress is never removed.
   */
  collectImages(now: number): void {
    const referenced = new Set<string>();
    for (const { questions } of this.db.query("SELECT questions FROM quizzes").all() as { questions: string }[]) {
      for (const question of JSON.parse(questions) as Question[]) {
        if (question.imageId) referenced.add(question.imageId);
      }
    }
    for (const name of readdirSync(this.imageDir)) {
      const path = join(this.imageDir, name);
      const id = name.replace(/\.jpg$/, "");
      if (!referenced.has(id) && now - statSync(path).mtimeMs > IMAGE_GRACE_MS) unlinkSync(path);
    }
  }

  // Export and import

  async export(id: number, user: User): Promise<QuizExport> {
    const quiz = this.get(id, user);
    const questions = await Promise.all(
      quiz.questions.map(async ({ imageId, ...question }) => {
        const file = imageId ? await this.image(imageId) : undefined;
        if (!file) return question;
        return { ...question, image: Buffer.from(await file.arrayBuffer()).toString("base64") };
      }),
    );
    return { format: EXPORT_FORMAT, version: EXPORT_VERSION, title: quiz.title, description: quiz.description, questions };
  }

  /** Creates a new quiz owned by the importing user. */
  async import(input: Record<string, unknown>, user: User): Promise<Quiz> {
    if (input.format !== EXPORT_FORMAT || input.version !== EXPORT_VERSION || !Array.isArray(input.questions)) {
      throw new HttpError(400, "import-invalid");
    }
    // Validate the text before storing any image, so a bad file leaves nothing behind.
    const withoutImages = input.questions.map((question: unknown) =>
      typeof question === "object" && question !== null ? { ...question, image: undefined, imageId: undefined } : question,
    );
    const checked = validateQuiz({ ...input, questions: withoutImages });
    if (!checked.ok) throw new HttpError(400, "import-invalid");

    const images = input.questions.map((question: { image?: unknown }) => {
      if (question.image === undefined) return undefined;
      if (typeof question.image !== "string") throw new HttpError(400, "import-invalid");
      const bytes = Buffer.from(question.image, "base64");
      if (bytes.length > MAX_IMAGE_BYTES || !isJpeg(bytes)) throw new HttpError(400, "import-invalid");
      return bytes;
    });

    const questions: Question[] = [];
    for (const [index, question] of checked.quiz.questions.entries()) {
      const bytes = images[index];
      questions.push(bytes ? { ...question, imageId: await this.saveImage(bytes) } : question);
    }
    return this.create({ ...checked.quiz, questions }, user);
  }

  // Internals

  private imagePath(id: string): string {
    return join(this.imageDir, `${id}.jpg`);
  }

  private row(id: number): QuizRow {
    const row = this.db.query(`${SELECT} WHERE quizzes.id = ?`).get(id) as QuizRow | null;
    if (!row) throw new HttpError(404, "not-found");
    return row;
  }

  private requireEditable(id: number, user: User): void {
    if (!canEdit(this.row(id), user)) throw new HttpError(403, "forbidden");
  }

  private validated(input: unknown): QuizInput {
    const result = validateQuiz(input);
    if (!result.ok) throw new HttpError(400, "quiz-invalid");
    return result.quiz;
  }
}

function canEdit(row: QuizRow, user: User): boolean {
  return user.isAdmin || row.owner_id === user.id;
}
