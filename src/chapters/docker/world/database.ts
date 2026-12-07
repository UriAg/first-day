/**
 * Lumen's MySQL data (script, section 9, "prod-01's data"): the `lumen` database in the
 * `lumen_dbdata` volume since the day Lumen first went up on prod-01, and the store's orders, one
 * about every 2 minutes. Only counts are ever shown (no personal data).
 *
 * Row sizes are implementation data: they make a `--databases lumen` dump of Friday 09:41 weigh
 * about 46 MB (`ls -lh` → `46M`, `docker cp` → `48.2MB`), as section 9 says.
 */
import {
  seedMysql,
  type Container,
  type DockerWorld,
  type MysqlData,
  type MysqlTable,
} from '../../../simulators/docker';
import { ordersPlaced } from '../apps/traffic';
import { FIRST_UP, anonymousVolumes, at, lumenVolume } from './base';

/** Act 6's start: Friday 12 December, 09:30. */
export const ACT6_START = at(12, 9, 30);

/** `lumen.orders` at Act 6's start (section 9). */
export const ORDERS_AT_ACT6 = 18342;
export const PRODUCTS = 312;
// script gap: the script never gives the customers' count; a plausible one for the store.
export const CUSTOMERS = 7215;

/** `lumen.orders` at `t` on prod-01, if the API took every order of the schedule. */
export const ordersAt = (t: number): number =>
  ORDERS_AT_ACT6 + ordersPlaced(t) - ordersPlaced(ACT6_START);

const table = (rows: number, rowBytes: number): MysqlTable => ({ rows, rowBytes });

/** The `lumen` database's tables with `orders` rows. */
export const lumenTables = (orders: number): Record<string, MysqlTable> => ({
  customers: table(CUSTOMERS, 742),
  orders: table(orders, 2_290),
  products: table(PRODUCTS, 1_810),
});

/** The data directory of prod-01's MySQL: root and `lumen` with their passwords, at `t`. */
export function prodData(t: number, passwords: { root: string; lumen: string }): MysqlData {
  return {
    initializedAt: FIRST_UP,
    version: '8.0.46',
    users: {
      root: { password: passwords.root, databases: '*' },
      lumen: { password: passwords.lumen, databases: ['lumen'] },
    },
    databases: { lumen: lumenTables(ordersAt(t)) },
  };
}

/** `.env`'s passwords (the values MySQL was given at init, and Lucía's rotation later). */
export const passwordsOf = (env: Record<string, string>) => ({
  root: env.DB_ROOT_PASSWORD ?? '',
  lumen: env.DB_PASSWORD ?? '',
});

/**
 * The volumes a snapshot built by hand has: `lumen_dbdata` with Lumen's data at the snapshot's
 * time, and the anonymous ones of its containers (redis's `/data`, D134).
 */
export function withVolumes(
  world: DockerWorld,
  containers: Container[],
  passwords: { root: string; lumen: string },
): DockerWorld {
  const volumes = [lumenVolume(), ...containers.flatMap(anonymousVolumes)];
  return seedMysql({ ...world, volumes }, 'lumen_dbdata', prodData(world.now, passwords));
}

/** `lumen.orders` set to `rows` in a volume's data (a snapshot pins the script's count). */
export function setOrders(world: DockerWorld, volume: string, rows: number): DockerWorld {
  const data = world.mysql?.[volume];
  const orders = data?.databases.lumen?.orders;
  if (!data || !orders) throw new Error(`no lumen.orders in ${volume}`);
  const lumen = { ...data.databases.lumen, orders: { ...orders, rows, lastId: rows } };
  return {
    ...world,
    mysql: { ...world.mysql, [volume]: { ...data, databases: { ...data.databases, lumen } } },
  };
}
