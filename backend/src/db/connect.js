import mongoose from 'mongoose';

let retryTimer;
let connecting = false;

function scheduleRetry(uri) {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    void openConnection(uri);
  }, 10000);
  retryTimer.unref?.();
}

async function openConnection(uri) {
  if (connecting || mongoose.connection.readyState === 1) return mongoose.connection.readyState === 1;
  connecting = true;
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    return true;
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    console.error('API is in degraded mode. Another connection attempt will run in 10 seconds.');
    scheduleRetry(uri);
    return false;
  } finally {
    connecting = false;
  }
}

export async function connectMongo() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not configured. API is starting in degraded mode.');
    return false;
  }

  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => console.warn('MongoDB connection lost. Waiting for reconnection.'));
  mongoose.connection.on('connected', () => console.log('Connected to MongoDB.'));
  return openConnection(uri);
}
