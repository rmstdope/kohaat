import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./auth";
import { CreatorLayout } from "./pages/CreatorLayout";
import { AdminPage } from "./pages/AdminPage";
import { HomePage } from "./pages/HomePage";
import { HostPage } from "./pages/HostPage";
import { LoginPage } from "./pages/LoginPage";
import { PlayPage } from "./pages/PlayPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { QuizEditorPage } from "./pages/QuizEditorPage";
import { QuizzesPage } from "./pages/QuizzesPage";
import { StartGamePage } from "./pages/StartGamePage";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/play/:pin" element={<PlayPage />} />
          <Route path="/host/:pin" element={<HostPage />} />
          <Route element={<CreatorLayout />}>
            <Route path="/quizzes" element={<QuizzesPage />} />
            <Route path="/quizzes/new" element={<QuizEditorPage />} />
            <Route path="/quizzes/:quizId" element={<QuizEditorPage />} />
            <Route path="/quizzes/:quizId/start" element={<StartGamePage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
