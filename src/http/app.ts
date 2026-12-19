import express, { type Express, type Request, type Response } from "express";
import { z } from "zod";
import { InvalidInputError, UnauthorizedError } from "../domain/errors.js";
import {
  approveDraft,
  listApprovals,
  rejectDraft,
  type ApprovalQueueDeps,
} from "../service/approval-queue.js";
import { login, type AuthDeps } from "../service/auth.js";
import { sendDomainError } from "./errors.js";

const loginBodySchema = z
  .object({
    approverId: z.string().min(1),
  })
  .strict();

const draftIdSchema = z.string().min(1);

export type HttpDeps = AuthDeps & ApprovalQueueDeps;

function headerApproverId(req: Request): string {
  const value = req.header("x-approver-id");
  if (!value) {
    throw new UnauthorizedError("X-Approver-Id is required");
  }
  return value;
}

export function createApp(deps: HttpDeps): Express {
  const app = express();
  app.use(express.json());

  app.post("/login", async (req: Request, res: Response) => {
    try {
      const body = loginBodySchema.parse(req.body);
      const approver = await login(deps, body.approverId);
      res.status(200).json({
        approverId: approver.approverId,
        name: approver.name,
        role: approver.role,
        region: approver.region,
      });
    } catch (error) {
      sendDomainError(res, error);
    }
  });

  app.get("/approvals", async (req: Request, res: Response) => {
    try {
      const approvals = await listApprovals(deps, headerApproverId(req));
      res.status(200).json(approvals);
    } catch (error) {
      sendDomainError(res, error);
    }
  });

  app.post("/approvals/:draftId/approve", async (req: Request, res: Response) => {
    try {
      const draftId = draftIdSchema.parse(req.params.draftId);
      const approval = await approveDraft(
        deps,
        headerApproverId(req),
        draftId,
      );
      res.status(200).json(approval);
    } catch (error) {
      sendDomainError(res, error);
    }
  });

  app.post("/approvals/:draftId/reject", async (req: Request, res: Response) => {
    try {
      const draftId = draftIdSchema.parse(req.params.draftId);
      const approval = await rejectDraft(
        deps,
        headerApproverId(req),
        draftId,
      );
      res.status(200).json(approval);
    } catch (error) {
      sendDomainError(res, error);
    }
  });

  app.use((error: unknown, _req: Request, res: Response, _next: unknown) => {
    if (error instanceof SyntaxError) {
      sendDomainError(res, new InvalidInputError("invalid JSON body"));
      return;
    }
    sendDomainError(res, error);
  });

  return app;
}
