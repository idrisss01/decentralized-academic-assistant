export type ApiRequestOptions = {
  authorized?: boolean;
  headers?: Record<string, string>;
};

export const testConfig = {
  baseUrl:
    process.env.ACADEMIC_ASSISTANT_API_URL ?? process.env.API_BASE_URL ?? "",
  token: process.env.ACADEMIC_ASSISTANT_TEST_TOKEN ?? "",
  walletAddress:
    process.env.ACADEMIC_ASSISTANT_TEST_WALLET ??
    "0x1111111111111111111111111111111111111111",
  courseId: process.env.ACADEMIC_ASSISTANT_TEST_COURSE ?? "CS101",
  forbiddenCourseId:
    process.env.ACADEMIC_ASSISTANT_TEST_FORBIDDEN_COURSE ?? "MATH500",
};

export const routes = {
  health: process.env.API_HEALTH_ROUTE ?? "/health",
  ragQuery: process.env.API_RAG_QUERY_ROUTE ?? "/api/rag/query",
  contractQuestion:
    process.env.API_CONTRACT_QUESTION_ROUTE ?? "/api/contract/questions",
};

function urlFor(path: string) {
  if (!testConfig.baseUrl) {
    throw new Error(
      "Set ACADEMIC_ASSISTANT_API_URL or API_BASE_URL before running API endpoint tests.",
    );
  }

  return new URL(path, testConfig.baseUrl).toString();
}

export async function apiRequest(
  method: string,
  path: string,
  body?: unknown,
  options: ApiRequestOptions = {},
) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers,
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (options.authorized && testConfig.token) {
    headers.Authorization = `Bearer ${testConfig.token}`;
  }

  if (options.authorized && !testConfig.token) {
    throw new Error(
      "Set ACADEMIC_ASSISTANT_TEST_TOKEN before running authorized API endpoint tests.",
    );
  }

  return fetch(urlFor(path), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function expectJson(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response.text();

  if (!contentType.includes("application/json")) {
    throw new Error(
      `Expected JSON response, received "${contentType}" with body: ${body}`,
    );
  }

  return body ? JSON.parse(body) : {};
}
