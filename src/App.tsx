import { Route, Routes } from "react-router";
import AuthLayout from "@/components/AuthLayout";
import FinalDashboard from "@/pages/FinalDashboard";
import Console from "@/pages/Console";
import DownloadsPage from "@/pages/DownloadsPage";
import Login from "@/pages/Login";
import NetworkPage from "@/pages/NetworkPage";
import NotFound from "@/pages/NotFound";
import SimulatorPage from "@/pages/SimulatorPage";
import "./App.css";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<FinalDashboard />} />
      <Route path="/simulador" element={<SimulatorPage />} />
      <Route path="/descargas" element={<DownloadsPage />} />
      <Route path="/red" element={<AuthLayout><NetworkPage /></AuthLayout>} />
      <Route path="/consola" element={<Console />} />
      <Route path="/login" element={<Login />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
