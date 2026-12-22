export interface IApiV2Response {
  data: unknown;
  errorCode: string | null;
  errorMessage: string | null;
  error3rdParty: string | null;
  error3rdMsg: string | null;
}
