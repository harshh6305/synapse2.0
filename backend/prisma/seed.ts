import { PrismaClient, RoleName, StorageTierType } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development seed script must not run in production with default credentials.')
  }

  const roles: { name: RoleName; description: string }[] = [
    { name: 'ADMIN', description: 'Full infrastructure, security, policy, and user control' },
    { name: 'USER', description: 'Standard personal & shared workspace storage access' },
    { name: 'VIEWER', description: 'Read-only access to explicitly shared objects' },
  ]

  for (const r of roles) {
    await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    })
  }

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'ADMIN' } })
  const userRole = await prisma.role.findUniqueOrThrow({ where: { name: 'USER' } })

  const defaultPass = process.env.SEED_DEV_PASSWORD || 'SynapseDev#2026'
  const passwordHash = await bcrypt.hash(defaultPass, 12)

  await prisma.user.upsert({
    where: { email: 'admin@synapse.local' },
    update: {},
    create: {
      name: 'Synapse Administrator',
      email: 'admin@synapse.local',
      passwordHash,
      roleId: adminRole.id,
      emailVerified: true,
      storageQuotaBytes: BigInt(1099511627776), // 1 TiB
    },
  })

  await prisma.user.upsert({
    where: { email: 'student@synapse.local' },
    update: {},
    create: {
      name: 'BTech Researcher',
      email: 'student@synapse.local',
      passwordHash,
      roleId: userRole.id,
      emailVerified: true,
      storageQuotaBytes: BigInt(107374182400), // 100 GiB
    },
  })

  const policies = [
    {
      name: 'Temporary Data',
      description: 'Scratch uploads and transient logs',
      replicationFactor: 1,
      erasureCoding: null,
      priority: 'Low',
      autoHeal: false,
    },
    {
      name: 'Standard Data',
      description: 'Default workspace documents and media',
      replicationFactor: 2,
      erasureCoding: 'RS(2+2)',
      priority: 'Normal',
      autoHeal: true,
    },
    {
      name: 'Frequently Accessed Data',
      description: 'Hot collaborative files',
      replicationFactor: 3,
      erasureCoding: null,
      priority: 'High',
      autoHeal: true,
    },
    {
      name: 'Critical Data',
      description: 'Immutable audits and critical datasets',
      replicationFactor: 4,
      erasureCoding: 'RS(2+2)',
      priority: 'Critical',
      autoHeal: true,
    },
  ]

  for (const p of policies) {
    await prisma.storagePolicy.upsert({
      where: { name: p.name },
      update: p,
      create: p,
    })
  }

  const defaultNodes = [
    { id: 'SYN-NODE-01', name: 'SYN-NODE-01', port: 5001, rackRegion: 'Rack A · Hot NVMe', tierClass: StorageTierType.HOT },
    { id: 'SYN-NODE-02', name: 'SYN-NODE-02', port: 5002, rackRegion: 'Rack A · Hot Mirror', tierClass: StorageTierType.HOT },
    { id: 'SYN-NODE-03', name: 'SYN-NODE-03', port: 5003, rackRegion: 'Rack B · Warm Pool', tierClass: StorageTierType.WARM },
    { id: 'SYN-NODE-04', name: 'SYN-NODE-04', port: 5004, rackRegion: 'Rack B · Cold Tier', tierClass: StorageTierType.COLD },
  ]

  for (const n of defaultNodes) {
    await prisma.storageNode.upsert({
      where: { id: n.id },
      update: {},
      create: {
        id: n.id,
        name: n.name,
        endpointUrl: `http://storage-node-${n.id.slice(-1)}:${n.port}`,
        ipAddress: `127.0.0.1`,
        port: n.port,
        rackRegion: n.rackRegion,
        tierClass: n.tierClass,
        status: 'OFFLINE', // Becomes ONLINE upon real heartbeat
        totalStorageBytes: BigInt(10737418240), // 10 GiB local volume default
      },
    })
  }

  await prisma.systemSetting.upsert({
    where: { key: 'load_balancing_algorithm' },
    update: {},
    create: { key: 'load_balancing_algorithm', value: 'RESOURCE_BASED' },
  })

  console.log('Seed completed cleanly.')
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
