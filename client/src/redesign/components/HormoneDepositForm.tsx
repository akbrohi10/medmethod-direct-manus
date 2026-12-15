import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { Toaster } from "sonner";
import superjson from "superjson";
import { COOKIE_NAME } from "@shared/const";
import { trpc } from "@/lib/trpc";
import { readPreviewBearerToken, resolveTrpcEndpoint } from "@/lib/trpcTransport";
import LpConsultationModal2 from "@/components/home1/LpConsultationModal2";
import "@/index.css";

// The original homepage component owns the contact, $50 deposit, enabled
// processor/mode, secure card fields and completion flow. Do not copy checkout.
const queryClient = new QueryClient();
const client = trpc.createClient({
  links: [httpBatchLink({
    url: resolveTrpcEndpoint(window.location.href),
    transformer: superjson,
    headers() {
      try {
        const token = readPreviewBearerToken(sessionStorage.getItem("manus-cookie"), COOKIE_NAME);
        if (token) return { Authorization: `Bearer ${token}` };
      } catch { /* Storage failure must not prevent the existing public form. */ }
      return {};
    },
    fetch(input, init) { return globalThis.fetch(input, { ...init, credentials: "include" }); },
  })],
});

function close() {
  window.parent.postMessage({ type: "mmd-redesign-deposit-close" }, window.location.origin);
}

// The shared modal closes itself when its exit-panel care-call link is used.
// Hand that exact destination to the parent before removal cancels frame navigation.
document.addEventListener("click", event => {
  const link = (event.target as Element).closest?.('a[href="/care-team-booking"]');
  if (!link) return;
  event.preventDefault();
  window.parent.postMessage({ type: "mmd-redesign-deposit-care-call" }, window.location.origin);
}, true);

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={client} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <div data-hj-suppress data-cs-mask>
        <LpConsultationModal2 open onClose={close} landingPage="/" startAtPayment homepageDemo={false} />
        <Toaster />
      </div>
    </QueryClientProvider>
  </trpc.Provider>,
);
