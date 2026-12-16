import mongoose from 'mongoose';
import { env } from './env';

export const connectDatabase = async (): Promise<void> => {
    try {
        await mongoose.connect(env.MONGODB_URI);
        console.log('MongoDB connected');
    } catch (error) {
        console.error('Failed to connect to MongoDB', (error as Error)?.name);
        throw error;
    }
};
