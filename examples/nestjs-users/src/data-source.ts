import 'dotenv/config';
import { DataSource } from 'typeorm';
import { databaseOptions } from './database-options';
import { User } from './users/user.entity';

export default new DataSource({
  ...databaseOptions(),
  entities: [User],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
});
