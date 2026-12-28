import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Provider } from "react-redux";

import App from "./App.jsx";
import store from "./redux/store/store.js";
import AppThemeProvider from "./theme/AppThemeProvider.jsx";
import { ToastProvider } from "./components/ui/Toast.jsx";
import ErrorBoundary from "./components/ui/ErrorBoundary.jsx";
import { I18nProvider } from "./lib/i18n.jsx";
import { installImageFallback } from "./lib/imageFallback.js";
import ServerWakingBanner from "./components/ui/ServerWakingBanner.jsx";
import { warmServer } from "./api/serverStatus.js";
import "./index.css";

installImageFallback();
// Wake the API (and its database) now, while the page loads.
warmServer();

/*
 * Provider order matters: the theme must wrap everything that renders, and the
 * error boundary sits inside it so a crash screen is still themed correctly.
 * Route protection now lives in the router rather than wrapping the tree, so a
 * redirect cannot fire before the destination route is known.
 */
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Provider store={store}>
      <I18nProvider>
      <AppThemeProvider>
        <ToastProvider>
          <BrowserRouter>
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
            <ServerWakingBanner />
          </BrowserRouter>
        </ToastProvider>
      </AppThemeProvider>
      </I18nProvider>
    </Provider>
  </React.StrictMode>
);
