export type QueryParams = (string | number | null)[] | undefined;

export interface QueryResult<T = unknown> {
  rows: T[];
  changes?: number;
}

export interface SqliteDriver {
  readonly kind: 'native' | 'wasm' | 'memory';
  init(): Promise<void>;
  execute(statement: string, params?: QueryParams): Promise<QueryResult>;
  executeMany(statements: string[]): Promise<void>;
  query<T>(statement: string, params?: QueryParams): Promise<T[]>;
  transaction<T>(operation: (executor: TransactionExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface TransactionExecutor {
  execute(statement: string, params?: QueryParams): Promise<QueryResult>;
  query<T>(statement: string, params?: QueryParams): Promise<T[]>;
}
