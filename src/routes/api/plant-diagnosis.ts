import { createFileRoute } from "@tanstack/react-router";

import { corsPreflight, withCors } from "@/lib/cors";
import { handlePlantDiagnosis } from "@/lib/plant-diagnosis.server";

export const Route = createFileRoute("/api/plant-diagnosis")({
  server: {
    handlers: {
      OPTIONS: () => corsPreflight(),
      POST: async ({ request }) => withCors(await handlePlantDiagnosis(request)),
    },
  },
});
