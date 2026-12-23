import { BrowserRouter, Routes, Route, Outlet } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import Home from './pages/Home';
import InDevelopment from './pages/InDevelopment';
import Login from './pages/Login';
import Profile from './pages/Profile';
import AdminPanel from './pages/AdminPanel';
import Events from './pages/Events';
import TeamPage from './pages/TeamPage';
import PlayerPage from './pages/PlayerPage';
import JudgePanel from './pages/JudgePanel';
import Register from './pages/Register';
import Tables from './pages/Tables';
import TournamentDetails from './pages/TournamentDetails';
import ForgotPassword from './pages/ForgotPassword';
import VerifyEmail from './pages/VerifyEmail';
import ResetPassword from './pages/ResetPassword';
import ProtectedRoute from './components/ProtectedRoute';
import CoachPanel from './pages/CoachPanel';



function LayoutWithHeader() {
  return (
    <div className="flex flex-col min-h-screen">
      <ScrollToTop />
      <Header />
      <main className="flex-grow">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/register" element={<><ScrollToTop /><Register /></>} />
        <Route path="/forgot-password" element={<><ScrollToTop /><ForgotPassword /></>} />
        <Route path="/verify-email/:token" element={<VerifyEmail />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route path="/profile" element={<ProtectedRoute roles={['Участник']}><Profile /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute roles={['Администратор']}><AdminPanel /></ProtectedRoute>} />
        <Route path="/team/:id" element={<TeamPage />} />
        <Route path="/player/:id" element={<PlayerPage />} />
        <Route path="/judge" element={<ProtectedRoute roles={['Судья']}><JudgePanel /></ProtectedRoute>} />
        <Route path="/coach" element={<ProtectedRoute roles={['Тренер']}><CoachPanel /></ProtectedRoute>} />

        <Route element={<LayoutWithHeader />}>
          <Route path="/login" element={<><ScrollToTop /><Login /></>} />
          <Route path="/" element={<Home />} />
          <Route path="/events" element={<Events />} />
          <Route path="/tables" element={<Tables />} />
          <Route path="/tables/:id" element={<TournamentDetails />} />
          <Route path="/privacy" element={<InDevelopment />} />
          <Route path="/terms" element={<InDevelopment />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;