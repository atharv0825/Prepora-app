import { LoadingScreen } from "@/components/layout/loading-screen";

// Signed-in app, first load: shown while the app layout loads the account, credits and config.
// Public pages have no loading screen, so their status codes and HTML stay as they are for search.
export default LoadingScreen;
