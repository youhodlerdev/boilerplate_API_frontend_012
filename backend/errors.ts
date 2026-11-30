export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const expired = () =>
  new ApiError(401, "session_expired", "Sign in again");
