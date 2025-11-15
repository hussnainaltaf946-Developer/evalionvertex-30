import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';
import url from 'url';
import { verifyToken } from '../utils/jwtUtils';
import { JwtPayload } from 'jsonwebtoken';

class WebSocketService {
  private wss!: WebSocketServer;
  private clients: Map<string, WebSocket> = new Map();

  public init(server: Server) {
    this.wss = new WebSocketServer({ server });
    this.wss.on('connection', (ws, req) => {
      try {
        const parameters = url.parse(req.url!, true);
        const token = parameters.query.token as string;

        if (!token) {
          ws.close(1008, 'Token not provided');
          return;
        }

        const decoded = verifyToken(token) as JwtPayload;
        const userId = decoded.userId;
        
        this.clients.set(userId, ws);
        console.log(`WebSocket client connected: ${userId}`);

        ws.on('close', () => {
          this.clients.delete(userId);
          console.log(`WebSocket client disconnected: ${userId}`);
        });

        ws.on('error', (error) => {
            console.error(`WebSocket error for user ${userId}:`, error);
            this.clients.delete(userId);
        });

      } catch (error) {
        console.error('WebSocket authentication error:', error);
        ws.close(1008, 'Invalid token');
      }
    });
  }

  public send(userId: string, type: string, payload: any) {
    const client = this.clients.get(userId);
    if (client && client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({ type, payload }));
      return true;
    }
    console.warn(`WebSocket client not found or not open for user: ${userId}`);
    return false;
  }
}

export const webSocketService = new WebSocketService();
