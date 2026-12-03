import { databaseOptions } from './database-options';

describe('Users Lab database isolation', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      DB_DATABASE: 'nest_users_test',
      DB_USERNAME: 'nest_lab',
      DB_PASSWORD: 'test_password',
      DB_PORT: '5544',
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('accepts the isolated test database', () => {
    expect(databaseOptions()).toMatchObject({
      database: 'nest_users_test',
      port: 5544,
      synchronize: false,
    });
  });

  it.each(['citywalk', 'app', '', 'production'])(
    'rejects unrelated database %s before connecting',
    (database) => {
      process.env.DB_DATABASE = database;
      expect(() => databaseOptions()).toThrow('Users Lab requires');
    },
  );

  it.each(['0', '65536', 'NaN', '1.5'])(
    'rejects invalid database port %s',
    (port) => {
      process.env.DB_PORT = port;
      expect(() => databaseOptions()).toThrow('Invalid DB_PORT');
    },
  );
});
