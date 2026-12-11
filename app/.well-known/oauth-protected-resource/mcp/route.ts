import { protectedResourceMetadataResponse } from "@/features/chatgpt-app/resource-metadata";

export const dynamic = "force-static";

export function GET(): Response {
  return protectedResourceMetadataResponse();
}
