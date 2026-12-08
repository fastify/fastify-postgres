const { test } = require('node:test')
const Fastify = require('fastify')
const pg = require('pg')
const fastifyPostgres = require('../index')
const { connectionString } = require('./helpers')
const { EventEmitter } = require('node:events')

test('Initalization log tests', async (t) => {
  const realConsole = global.console
  const ctx = {}

  test.beforeEach(() => {
    ctx.fastify = require('fastify')()
    ctx.pg = {
      ...require('pg'),
      native: null
    }
    ctx.native = pg.native
  })

  test.afterEach(() => {
  // Really would just remove the module from the
  // cache.
    ctx.pg.native = ctx.native
    global.console = realConsole
  })

  await t.test('Should print warning when native module not installed', async (t) => {
    t.plan(2)

    global.console.warn = (msg) => t.assert.strictEqual(msg, "pg-native not installed, can't use native option - fallback to pg module")

    const fastify = Fastify()
    t.after(() => {
      fastify.close()
    })

    await ctx.fastify.register(fastifyPostgres, {
      connectionString,
      native: true,
      pg: ctx.pg
    })

    const ready = await ctx.fastify.ready()
    t.assert.ok(ready)
  })
})

test('Should log pool and client errors', async (t) => {
  const fastify = Fastify()
  const loggedErrors = []
  let pool

  fastify.log.error = (err) => loggedErrors.push(err)

  class FakePool extends EventEmitter {
    constructor () {
      super()
      pool = this
    }

    connect () {}
    query () {}
    end (cb) { cb() }
  }

  t.after(() => fastify.close())

  await fastify.register(fastifyPostgres, {
    pg: { ...pg, Pool: FakePool }
  })

  await fastify.ready()

  const client = new EventEmitter()
  pool.emit('acquire', client)

  const clientError = new Error('Client error')
  client.emit('error', clientError)

  pool.emit('release', null, client)

  t.assert.strictEqual(client.listenerCount('error'), 0)

  const poolError = new Error('Pool error')
  pool.emit('error', poolError)

  t.assert.deepStrictEqual(loggedErrors, [clientError, poolError])
})
