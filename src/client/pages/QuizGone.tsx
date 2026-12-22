import { Link } from "react-router";
import { texts } from "../texts";

/** For a quiz that was deleted, or that the person may not see: the two look the same. */
export function QuizGone() {
  return (
    <>
      <p>
        <Link to="/quizzes">← {texts.editor.back}</Link>
      </p>
      <p className="error" role="alert">
        {texts.quizzes.gone}
      </p>
    </>
  );
}
