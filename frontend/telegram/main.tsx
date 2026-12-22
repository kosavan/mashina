import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import "../src/style.css";
import Demo from "./Demo";
import { BrandMark } from "../src/BrandMark";
import { Button } from "../src/components/ui/button";
import "../src/identity.css";
import "../src/garage.css";
import "../src/glass.css";
import "./telegram.css";
import { say, prepareViewport } from "./bridge";
import { connect, type GarageSession } from "./session";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      networkMode: "always",
      retry: false,
      refetchOnWindowFocus: false,
      gcTime: 0,
    },
  },
});
function Boot() {
  const [session, set] = useState<GarageSession>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    connect()
      .then(set)
      .catch((e) => setError(e.message));
  }, [attempt]);
  if (session) return <Demo account={session} />;
  return (
    <div className="app-loader">
      <BrandMark />
      <span>MASHINA</span>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <Button
            onClick={() => {
              setError("");
              retry(attempt + 1);
            }}
          >
            {say("Попробовать снова", "Try again")}
          </Button>
        </>
      ) : (
        <div className="loading-line" />
      )}
    </div>
  );
}
prepareViewport();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <Boot />
  </QueryClientProvider>,
);
