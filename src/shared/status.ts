/** Response of GET /api/status. */
export interface Status {
  revision: string;
  /** Number of times the server has started against this database. */
  starts: number;
}
