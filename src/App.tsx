import { useEffect, useState } from "react";
import { Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import HomeScreen from "./screens/HomeScreen";
import SettingsScreen from "./screens/SettingsScreen";
import AiSettingsScreen from "./screens/settings/AiSettingsScreen";
import Onboarding, { ONBOARDED_KEY, type OnboardingNext } from "./screens/onboarding/Onboarding";
import PagesScreen from "./screens/pages/PagesScreen";
import SignScreen from "./screens/sign/SignScreen";
import ViewerScreen from "./screens/viewer/ViewerScreen";
import { useToast } from "./contexts/ToastContext";
import { useWorkspace } from "./contexts/WorkspaceContext";
import { useAutoUpdateCheck } from "./hooks/useAutoUpdateCheck";
import { useLaunchFiles } from "./hooks/useLaunchFiles";
import { pickPdfs } from "./lib/dialogs";
import { hideSplash } from "./lib/splash";

/** A fresh editor per mode, so switching from Split to Edit starts clean. */
function PagesRoute() {
  const { mode } = useParams();
  return <PagesScreen key={mode} />;
}

export default function App() {
  useLaunchFiles();
  useAutoUpdateCheck();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { openPaths } = useWorkspace();
  const [onboarding, setOnboarding] = useState(() => !localStorage.getItem(ONBOARDED_KEY));

  useEffect(() => hideSplash(), []);

  // Settings → "Show the welcome tour" navigates here with ?welcome=1.
  useEffect(() => {
    if (new URLSearchParams(location.search).get("welcome") === "1") {
      setOnboarding(true);
      void navigate(location.pathname, { replace: true });
    }
  }, [location, navigate]);

  const finishOnboarding = async (next: OnboardingNext) => {
    setOnboarding(false);
    if (next === "ai") {
      void navigate("/settings/ai");
    } else if (next === "open") {
      const paths = await pickPdfs(false);
      if (!paths.length) return void navigate("/");
      const { opened, errors } = await openPaths(paths, "replace");
      errors.forEach((e) => toast.show("error", e));
      void navigate(opened.length ? "/view" : "/");
    }
  };

  return (
    <>
      <Routes>
        <Route index element={<HomeScreen />} />
        <Route path="view" element={<ViewerScreen />} />
        <Route path="pages/:mode" element={<PagesRoute />} />
        <Route path="sign" element={<SignScreen />} />
        <Route path="settings" element={<SettingsScreen />} />
        <Route path="settings/ai" element={<AiSettingsScreen />} />
      </Routes>
      {onboarding && <Onboarding onFinish={(next) => void finishOnboarding(next)} />}
    </>
  );
}
