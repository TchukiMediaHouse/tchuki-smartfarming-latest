import { createFileRoute } from "@tanstack/react-router";

import { corsPreflight, withCors } from "@/lib/cors";
import { handleFarmChat } from "@/lib/farm-chat.server";

export const Route = createFileRoute("/api/farm-chat")({
  server: {
    handlers: {
      OPTIONS: () => corsPreflight(),
      POST: async ({ request }) => withCors(await handleFarmChat(request)),
    },
  },
});
