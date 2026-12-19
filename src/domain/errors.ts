export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidInputError extends DomainError {}

export class ResourceMissingError extends DomainError {}

export class AuditWriteError extends DomainError {}
