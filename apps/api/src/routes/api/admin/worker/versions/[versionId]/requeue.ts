import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleInspectionAction } from "../../../../_lib/worker-admin";

export default function handler(req: VercelRequest, res: VercelResponse) {
  return handleInspectionAction(req, res, "requeue");
}
