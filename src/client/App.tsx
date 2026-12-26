import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./auth";
import { CreatorLayout } from "./pages/CreatorLayout";
import { AccountPage } from "./pages/AccountPage";
import { AdminPage } from "./pages/AdminPage";
import { CodePage } from "./pages/CodePage";
import { ConnectPage } from "./pages/ConnectPage";
import { EmailLoginPage } from "./pages/EmailLoginPage";
import { ForgotPage } from "./pages/ForgotPage";
import { HomePage } from "./pages/HomePage";
import { HostPage } from "./pages/HostPage";
import { LoginPage } from "./pages/LoginPage";
import { NewPasswordPage } from "./pages/NewPasswordPage";
import { PlayPage } from "./pages/PlayPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { QuizEditorPage } from "./pages/QuizEditorPage";
import { QuizzesPage } from "./pages/QuizzesPage";
import { ResetCodePage } from "./pages/ResetCodePage";
import { SignupPage } from "./pages/SignupPage";
import { StartGamePage } from "./pages/StartGamePage";

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/email" element={<EmailLoginPage />} />
          <Route path="/login/email/new" element={<SignupPage />} />
          <Route path="/login/email/code" element={<CodePage />} />
          <Route path="/login/email/forgot" element={<ForgotPage />} />
          <Route path="/login/email/forgot/code" element={<ResetCodePage />} />
          <Route path="/login/email/forgot/password" element={<NewPasswordPage />} />
          <Route path="/connect" element={<ConnectPage />} />
          <Route path="/connect/:ticket" element={<ConnectPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/play/:pin" element={<PlayPage />} />
          <Route path="/host/:pin" element={<HostPage />} />
          <Route element={<CreatorLayout />}>
            <Route path="/quizzes" element={<QuizzesPage />} />
            <Route path="/quizzes/new" element={<QuizEditorPage />} />
            <Route path="/quizzes/:quizId" element={<QuizEditorPage />} />
            <Route path="/quizzes/:quizId/start" element={<StartGamePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/admin" element={<AdminPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
