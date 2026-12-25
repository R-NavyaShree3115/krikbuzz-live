\# Krikbuzz Live\
\
A real-time cricket match centre: live scoreboard, ball-by-ball feed with AI commentary, over-by-over predictions with a leaderboard, moderated fan chat, and "Ask the match" Q&A that can only answer from stored data.\
\
\*\*Live Demo:\*\* https\://krikbuzz-live-production-6efc83d6.up.railway.app/\
\
\*\*Health Check:\*\* https\://krikbuzz-live-production-6efc83d6.up.railway.app/api/health\
\
\*\*Architecture:\*\* [ARCHITECTURE.md]\(ARCHITECTURE.md)\
\
\---\
\
\## Screenshots\
\
\### Live Match\
![Live Match]\(pics/live.png)\
\
\### Ball-by-Ball Feed\
![Ball-by-Ball Feed]\(pics/feed.png)\
\
\### Predictions\
![Predictions]\(pics/predict.png)\
\
\### Leaderboard\
![Leaderboard]\(pics/leaderboard.png)\
\
\### Fan Chat\
![Fan Chat]\(pics/chat.png)\
\
\### Ask the Match\
![Ask the Match]\(pics/ask.png)\
\
\---\
\
\## Technology Stack\
\
\| Technology | Purpose |\
\|---|---|\
\| Node.js 22 | Backend runtime |\
\| Express | REST API |\
\| React 19 | Frontend |\
\| Vite | Frontend build tool and development server |\
\| PostgreSQL 16 | Persistent database |\
\| Redis 7 | Pub/Sub and shared rate limiting |\
\| WebSocket (\`ws\`) | Real-time communication |\
\| Docker | Containerization |\
\| Docker Compose | Multi-container orchestration |\
\| Nginx | Reverse proxy and load balancing |\
\| Railway | Deployment |\
\
The application uses plain WebSockets through the \`ws\` library, not Socket.IO. The required WebSocket endpoint is \`/ws?matchId=&since=\`.\
\
\## Features\
\
\- Live cricket scoreboard with continuously updating scores.\
\- Ball-by-ball feed with sequential delivery IDs.\
\- Real-time updates using WebSockets.\
\- Reconnection and replay of missed deliveries.\
\- Next-over predictions with three scoring buckets: \`0-5\`, \`6-10\`, and \`11+\`.\
\- Leaderboard with prediction points.\
\- Fan chat with rate limiting and moderation.\
\- AI-assisted ball commentary.\
\- Ask the match using stored match data.\
\- Innings summaries with key highlights.\
\- Mobile-friendly React interface.\
\- Offline PWA shell and cached scorecard.\
\- Optional voice-based match questions.\
\- Optional wicket push notifications.\
\- Two Node.js application instances communicating through Redis.\
\- PostgreSQL persistence for match data.\
\
\## Architecture\
\
\`\`\`mermaid\
flowchart LR\
&#x20;   F["Fans / React PWA"] <-->|"REST + WebSocket"| N["Nginx"]\
&#x20;   N --> A1["Node.js App 1"]\
&#x20;   N --> A2["Node.js App 2"]\
&#x20;   A1 <--> P[("PostgreSQL")]\
&#x20;   A2 <--> P\
&#x20;   A1 <--> R[("Redis")]\
&#x20;   A2 <--> R\
&#x20;   A1 -.-> L["Optional LLM"]\
&#x20;   A2 -.-> L\
\`\`\`\
\
\### Docker containers\
\
Docker Compose runs the following services:\
\
\| Container | Purpose |\
\|---|---|\
\| \`nginx\` | Reverse proxy and load balancing |\
\| \`app1\` | First Node.js application instance |\
\| \`app2\` | Second Node.js application instance |\
\| \`db\` | PostgreSQL database |\
\| \`redis\` | Redis Pub/Sub and shared rate limiting |\
\
\## Live Demo\
\
Open the deployed application:\
\
https\://krikbuzz-live-production-6efc83d6.up.railway.app/\
\
Health endpoint:\
\
https\://krikbuzz-live-production-6efc83d6.up.railway.app/api/health\
\
The \`demo\` match is designed to generate deliveries continuously. The simulator uses a randomized delivery interval, with a default range of 2,000–2,800 milliseconds.\
\
\## Test Logins\
\
\| Role | Email | Password |\
\|---|---|---|\
\| Fan | Register through the Sign Up page | Set during registration |\
\| Admin | \`admin\@krikbuzz.live\` | \`admin12345\` (default local Docker credentials) |\
\
Admin credentials should be configured through environment variables for deployment.\
\
\## Run Locally\
\
\### Requirements\
\
\- Node.js 22\
\- Docker Desktop\
\- PostgreSQL 16\
\- Redis 7\
\- Git\
\
\### Option 1: Run with Docker Compose\
\
Clone the repository:\
\
\`\`\`bash\
git clone https\://github.com/R-NavyaShree3115/krikbuzz-live.git\
cd krikbuzz-live\
\`\`\`\
\
Start the application:\
\
\`\`\`bash\
docker compose up --build\
\`\`\`\
\
Open:\
\
\`\`\`text\
http\://localhost:8080\
\`\`\`\
\
Docker Compose starts Nginx, two Node.js application instances, PostgreSQL, and Redis.\
\
Stop the containers:\
\
\`\`\`bash\
docker compose down\
\`\`\`\
\
Stop containers and remove database volume:\
\
\`\`\`bash\
docker compose down -v\
\`\`\`\
\
\*\*Warning:\*\* \`docker compose down -v\` deletes the persisted local database volume.\
\
\### Option 2: Run Without Docker\
\
Start PostgreSQL and Redis first.\
\
Create the database:\
\
\`\`\`bash\
createdb krikbuzz\
\`\`\`\
\
Create the environment file:\
\
\`\`\`bash\
cp .env.example .env\
\`\`\`\
\
Install frontend dependencies and build:\
\
\`\`\`bash\
cd client\
npm ci\
npm run build\
cd ..\
\`\`\`\
\
Install backend dependencies:\
\
\`\`\`bash\
cd server\
npm ci\
\`\`\`\
\
Start the backend:\
\
\`\`\`bash\
CLIENT_DIR=../client/dist ADMIN_EMAIL=admin\@krikbuzz.live ADMIN_PASSWORD=admin12345 DATABASE_URL=postgres\://postgres\@localhost:5432/krikbuzz REDIS_URL=redis\://localhost:6379 npm start\
\`\`\`\
\
For frontend development, run:\
\
\`\`\`bash\
cd client\
npm run dev\
\`\`\`\
\
For backend development, run:\
\
\`\`\`bash\
cd server\
npm run dev\
\`\`\`\
\
Vite proxies \`/api\` and \`/ws\` requests to the backend during development.\
\
\## API Endpoints\
\
\| Method | Endpoint | Description |\
\|---|---|---|\
\| GET | \`/api/health\` | Health check |\
\| POST | \`/api/auth/signup\` | Register a fan |\
\| POST | \`/api/auth/login\` | Authenticate a user |\
\| GET | \`/api/matches\` | List matches |\
\| GET | \`/api/matches/:id\` | Get match details |\
\| GET | \`/api/matches/:id/balls?since=\<seq>\` | Retrieve deliveries after a sequence number |\
\| WebSocket | \`/ws?matchId=\<id>&since=\<seq>\` | Receive real-time match events |\
\| POST | \`/api/matches/:id/predictions\` | Submit a prediction |\
\| GET | \`/api/matches/:id/leaderboard\` | Retrieve leaderboard |\
\| GET | \`/api/matches/:id/chat\` | Retrieve chat messages |\
\| POST | \`/api/matches/:id/chat\` | Send a chat message |\
\| POST | \`/api/matches/:id/ask\` | Ask a question about the match |\
\| GET | \`/api/matches/:id/innings/:n/summary\` | Retrieve innings summary |\
\| POST | \`/api/matches/:id/simulate\` | Control match simulator (admin only) |\
\| POST | \`/api/matches\` | Create a match (admin only) |\
\
\### Authentication\
\
Protected endpoints use JWT authentication:\
\
\`\`\`http\
Authorization: Bearer \<token>\
\`\`\`\
\
\### WebSocket Events\
\
The WebSocket endpoint is:\
\
\`\`\`text\
/ws?matchId=\<id>&since=\<seq>\
\`\`\`\
\
Supported events include:\
\
\- \`ball\`\
\- \`commentary\`\
\- \`chat\`\
\- \`over_result\`\
\- \`leaderboard\`\
\- \`innings_summary\`\
\- \`match_result\`\
\
Each ball event contains an increasing sequence number.\
\
\## Important Implementation Details\
\
\### 1. Real-Time Ball Delivery\
\
Each delivery is persisted in PostgreSQL and assigned a sequence number.\
\
The backend publishes committed deliveries to connected WebSocket clients. Redis Pub/Sub distributes events between application instances.\
\
\### 2. Reconnection and Replay\
\
Clients reconnect using their last received sequence number:\
\
\`\`\`text\
/ws?matchId=demo&since=120\
\`\`\`\
\
The server retrieves deliveries with sequence numbers greater than the supplied value and sends them in order.\
\
Live events are queued during replay to avoid missing deliveries while the client catches up.\
\
\### 3. Predictions\
\
Fans predict the total runs in the next over using one of three buckets:\
\
\- \`0-5\`\
\- \`6-10\`\
\- \`11+\`\
\
Scoring:\
\
\| Prediction result | Points |\
\|---|---:|\
\| Exact bucket | 10 |\
\| Adjacent bucket | 3 |\
\| Incorrect bucket | 0 |\
\
Predictions are locked when the first delivery of the predicted over begins.\
\
\### 4. Chat and Moderation\
\
The chat system includes:\
\
\- Message persistence.\
\- Per-user rate limiting.\
\- Text normalization.\
\- English and Hindi abuse checks.\
\- Moderation responses for blocked messages.\
\
The configured rate limit is five messages per user per ten seconds.\
\
\### 5. AI Commentary and Ask the Match\
\
AI commentary is generated using match delivery data.\
\
Ask the match uses stored deliveries as its source of truth. The LLM can assist with classifying question intent, but answers and statistics are generated from server-side match data.\
\
Unsupported questions are refused instead of generating unverified statistics.\
\
\### 6. Redis Pub/Sub\
\
Redis distributes match events between the two Node.js application instances.\
\
This allows WebSocket clients connected to different instances to receive the same match updates.\
\
\### 7. Database Persistence\
\
PostgreSQL stores match deliveries and application data. Sequence numbers are assigned within transactions using a per-match advisory lock to prevent concurrent writers from generating conflicting sequence numbers.\
\
\## Testing\
\
Run unit tests:\
\
\`\`\`bash\
cd server\
npm run test:unit\
\`\`\`\
\
Create the test database once:\
\
\`\`\`bash\
createdb krikbuzz_test\
\`\`\`\
\
Run the full test suite:\
\
\`\`\`bash\
npm test\
\`\`\`\
\
Run the load test:\
\
\`\`\`bash\
npm run loadtest -- http\://localhost:3000 100 6\
\`\`\`\
\
The test suite covers the application components described in the project, including authentication, sequence handling, WebSocket replay, predictions, chat moderation, Ask grounding, summaries, and Redis fan-out.\
\
\## Environment Variables\
\
Configure the following variables in \`.env\`:\
\
\| Variable | Purpose |\
\|---|---|\
\| \`DATABASE_URL\` | PostgreSQL connection string |\
\| \`JWT_SECRET\` | JWT signing secret |\
\| \`ADMIN_EMAIL\` | Admin account email |\
\| \`ADMIN_PASSWORD\` | Admin account password |\
\| \`REDIS_URL\` | Redis connection string |\
\| \`LLM_API_KEY\` | Optional LLM provider API key |\
\| \`LLM_BASE_URL\` | Optional LLM API base URL |\
\| \`LLM_MODEL\` | LLM model name |\
\| \`BALL_INTERVAL_MIN_MS\` | Minimum simulator delivery interval |\
\| \`BALL_INTERVAL_MAX_MS\` | Maximum simulator delivery interval |\
\| \`DEMO_ACTIVITY\` | Enable or disable synthetic demo activity |\
\| \`VAPID_PUBLIC_KEY\` | Push notification public key |\
\| \`VAPID_PRIVATE_KEY\` | Push notification private key |\
\| \`VITE_VIDEO_STREAM_URL\` | Optional HLS video stream |\
\| \`VITE_YOUTUBE_VIDEO_ID\` | Optional YouTube video embed |\
\
The default simulator interval is 2,000–2,800 milliseconds. Keep the maximum below 3,000 milliseconds to maintain the required delivery frequency.\
\
\## Bonus Features\
\
\- \*\*Offline PWA:\*\* Service worker caches the application shell and last scorecard.\
\- \*\*Voice Ask:\*\* Uses the browser Web Speech API for voice questions.\
\- \*\*Wicket Notifications:\*\* Supports browser push notifications when VAPID keys are configured.\
\- \*\*Optional Video:\*\* Supports an authorized HLS stream or YouTube embed.\
\
\## Project Structure\
\
\`\`\`text\
krikbuzz-live/\
│\
├── client/\
│   ├── public/\
│   └── src/\
│\
├── server/\
│   └── src/\
│\
├── pics/\
│   ├── live.png\
│   ├── feed.png\
│   ├── predict.png\
│   ├── leaderboard.png\
│   ├── chat.png\
│   └── ask.png\
│\
├── Docs/\
│   ├── PRD.MD\
│   ├── RULES.MD\
│   ├── DESIGN.MD\
│   ├── TASKS.MD\
│   └── MEMORY.MD\
│\
├── docker-compose.yml\
├── render.yaml\
├── .env.example\
├── .gitignore\
├── README.md\
└── ARCHITECTURE.md\
\`\`\`\
\
\## Deployment\
\
The application is deployed on Railway:\
\
https\://krikbuzz-live-production-6efc83d6.up.railway.app/\
\
Health check:\
\
https\://krikbuzz-live-production-6efc83d6.up.railway.app/api/health\
\
For deployment, configure the PostgreSQL and Redis connection strings using the hosting provider's environment variables. Set a secure \`JWT_SECRET\` and configure the optional LLM and push notification credentials as needed.\
\
The simulator requires an always-on application process to keep the demo match running.\
\
\## AI Usage\
\
AI tools were used to assist with implementation, debugging, documentation, and selected AI-powered features.\
\
The application uses server-side validation and stored match data for scoring, sequence numbers, predictions, and match statistics.\
\
\## Author\
\
\*\*R. Navyashree\*\*  \
Information Science and Engineering  \
Bangalore Institute of Technology\
\
GitHub: https\://github.com/R-NavyaShree3115