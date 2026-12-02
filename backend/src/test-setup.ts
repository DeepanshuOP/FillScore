import { beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../.env.test') });
delete process.env.SENTRY_DSN; // tests never report to Sentry, whatever the shell has

let mongod: MongoMemoryServer;

// Guard against accidental live database mutations
const originalConnect = mongoose.connect;
mongoose.connect = async function(uri: string, ...args: any[]) {
    const isAtlas = uri.includes('mongodb.net');
    
    const conn = await originalConnect.apply(this, [uri, ...args] as any);
    
    if (isAtlas) {
        // Hard guard to prevent dropping any collections or databases on Atlas
        const dropGuard = async () => {
            throw new Error(`GUARD: Atlas connection dropDatabase/dropCollection blocked.`);
        };
        conn.connection.dropDatabase = dropGuard as any;
        conn.connection.dropCollection = dropGuard as any;
    }
    
    return conn;
};

// Global Mongoose plugin to prevent any schema writes to an Atlas connection
mongoose.plugin((schema) => {
    // Mongoose 9 passes no `next` to a hook: a hook refuses by throwing (same rule as before: any write on an Atlas connection is refused).
    const writeGuard = function() {
        const isAtlas = mongoose.connection.host?.includes('mongodb.net');
        if (isAtlas) {
            throw new Error('GUARD: Writes to Atlas are strictly prohibited in tests.');
        }
    };

    schema.pre('save', writeGuard as any);
    schema.pre('updateOne', writeGuard as any);
    schema.pre('updateMany', writeGuard as any);
    schema.pre('findOneAndUpdate', writeGuard as any);
    schema.pre('insertMany', writeGuard as any);
    schema.pre('deleteOne', writeGuard as any);
    schema.pre('deleteMany', writeGuard as any);
    schema.pre('findOneAndDelete', writeGuard as any);
});

beforeAll(async () => {
    // Save original URI so specific tests (like whale.test.ts) can opt-out and connect to Atlas for read-only seeded data
    if (process.env.MONGODB_URI) {
        process.env.ORIGINAL_MONGODB_URI = process.env.MONGODB_URI;
    }

    // Start in-memory server and override the default MONGODB_URI for the test process
    mongod = await MongoMemoryServer.create({
        instance: {
            storageEngine: 'wiredTiger',
            launchTimeout: 120000
        },
        // Uses a local mongod install when MONGOMS_SYSTEM_BINARY is set in the
        // environment (not committed); otherwise mongodb-memory-server downloads
        // and caches its own binary, which works on any machine including CI.
        ...(process.env.MONGOMS_SYSTEM_BINARY
            ? { binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } }
            : {})
    });
    process.env.MONGODB_URI = mongod.getUri();
});

afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
        if (!mongoose.connection.host?.includes('mongodb.net')) {
            await mongoose.connection.dropDatabase();
        }
        await mongoose.disconnect();
    }
    if (mongod) {
        await mongod.stop();
    }
});
