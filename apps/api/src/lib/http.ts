export class ApiError extends Error {
  statusCode: number;
  code?: string;

  constructor(statusCode: number, message: string, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function badRequest(message: string, code?: string): never {
  throw new ApiError(400, message, code);
}

export function unauthorized(message = 'Sesi tidak valid. Silakan login kembali.'): never {
  throw new ApiError(401, message, 'unauthorized');
}

export function forbidden(message = 'Anda tidak memiliki akses.'): never {
  throw new ApiError(403, message, 'forbidden');
}

export function notFound(message = 'Data tidak ditemukan.'): never {
  throw new ApiError(404, message, 'not_found');
}

export function conflict(message: string): never {
  throw new ApiError(409, message, 'conflict');
}
