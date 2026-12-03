export function databaseOptions() {
  const database = process.env.DB_DATABASE;
  if (database !== 'nest_users' && database !== 'nest_users_test') {
    throw new Error(
      'Users Lab requires DB_DATABASE=nest_users or nest_users_test',
    );
  }
  const port = Number(process.env.DB_PORT ?? 5544);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid DB_PORT');
  }
  if (!process.env.DB_USERNAME || !process.env.DB_PASSWORD) {
    throw new Error('DB_USERNAME and DB_PASSWORD are required');
  }
  return {
    type: 'postgres' as const,
    host: process.env.DB_HOST ?? '127.0.0.1',
    port,
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database,
    synchronize: false,
  };
}
