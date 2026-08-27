import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeProvider } from "./lib/ThemeContext";
import ProtectedRoute from "./auth/ProtectedRoute";
import Layout from "./components/Layout";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Overview from "./pages/Overview";
import Queue from "./pages/Queue";
import Decisions from "./pages/Decisions";
import Search from "./pages/Search";
import Models from "./pages/Models";
import System from "./pages/System";
import Users from "./pages/Users";
import Upload from "./pages/Upload";

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* public */}
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            {/* protected dashboard */}
            <Route path="/dashboard" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
              <Route index element={<Overview />} />
              <Route path="queue" element={<Queue />} />
              <Route path="decisions" element={<Decisions />} />
              <Route path="search" element={<Search />} />
              <Route path="models" element={<Models />} />
              <Route path="system" element={<ProtectedRoute role="admin"><System /></ProtectedRoute>} />
              <Route path="users" element={<ProtectedRoute role="admin"><Users /></ProtectedRoute>} />
              <Route path="upload" element={<Upload />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
