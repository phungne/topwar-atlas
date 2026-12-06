export interface IResponseHeadersDTO {
  etag?: BASE.TString;
}

export interface IRequestResult {
  payload?: unknown;
  headers?: IResponseHeadersDTO | null;
}
