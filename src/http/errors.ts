import type { Response } from "express";
import { ZodError } from "zod";
import {
  AuditWriteError,
  DomainError,
  ForbiddenError,
  InvalidInputError,
  NotFoundError,
  UnauthorizedError,
} from "../domain/errors.js";

export function sendDomainError(res: Response, error: unknown): void {
  if (error instanceof ZodError || error instanceof InvalidInputError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof UnauthorizedError) {
    res.status(401).json({ error: error.message });
    return;
  }
  if (error instanceof ForbiddenError) {
    res.status(403).json({ error: error.message });
    return;
  }
  if (error instanceof NotFoundError) {
    res.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof AuditWriteError) {
    res.status(500).json({ error: error.message });
    return;
  }
  if (error instanceof DomainError) {
    res.status(400).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : "request failed";
  res.status(500).json({ error: message });
}
