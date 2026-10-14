# Blogposts Server

A REST API for a blog platform, supporting posts, categories, user profiles, image uploads, comments, likes, and recent activity.

Built with Node.js ES Modules, Express 5, PostgreSQL (`pg`), Supabase Auth/Storage, and Multer. Includes configuration for deployment on Vercel.

## Prerequisites

- Node.js **22 or later**, as required by the installed version of `@supabase/supabase-js`
- npm
- PostgreSQL with SSL support and the application's schema already configured
- A Supabase project for Auth and Storage

## Getting Started

Install dependencies from the project directory:

```bash
npm ci
```

Create a `.env` file in the project root, replacing the placeholders with your actual values:

```dotenv
PORT=4000
NODE_ENV=development
DATABASE_URL=postgresql://USERNAME:PASSWORD@HOST:5432/DATABASE
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
```

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port; defaults to `4000` |
| `NODE_ENV` | Setting this to `production` excludes localhost from the CORS allowlist |
| `DATABASE_URL` | PostgreSQL connection string |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Key for the client used to verify access tokens |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side key for Storage operations; falls back to the anon key when omitted, which may lack permission to create buckets or upload files |

Keep the service role key on the server. The `.env` file is already excluded by `.gitignore`.

Start development mode with Nodemon, which restarts the server when files change:

```bash
npm run dev
```

Or start the server directly:

```bash
npm start
```

The API is available at `http://localhost:4000` unless you change `PORT`.

## Database and Storage

This repository does not include a complete SQL schema, seed data, or migrations to initialize the database. Before using database-backed endpoints, prepare a schema compatible with the SQL in `routes/` and `utils/notificationHelper.js`.

The code references the following tables and columns. This inventory is a reference, not a complete DDL specification:

| Table | Referenced columns |
| --- | --- |
| `users` | `id`, `username`, `name`, `profile_pic`, `role` |
| `categories` | `id`, `name` |
| `posts` | `id`, `title`, `image`, `category_id`, `description`, `content`, `status_id`, `user_id`, `likes_count`, `date` |
| `comments` | `id`, `post_id`, `user_id`, `comment_text`, `created_at` |
| `likes` | `id`, `post_id`, `user_id` |
| `notifications` | `user_id`, `actor_id`, `type`, `title`, `message`, `post_id` |

- `users.id` must accept Supabase Auth user IDs. Related columns must use compatible types.
- The application uses `posts.status_id = 1` for published posts and `2` for drafts.
- Columns omitted from INSERT statements, such as generated IDs and timestamps, need appropriate defaults in your schema.
- At startup, the application asynchronously attempts to run `ALTER TABLE posts ADD COLUMN IF NOT EXISTS user_id TEXT;`. The `posts` table must already exist, and the database user needs appropriate permissions.
- The database connection in `utils/db.js` sets `ssl.rejectUnauthorized: false`. This configuration will not work with a local PostgreSQL instance that has SSL disabled.
- Upload endpoints attempt to create public buckets named `profiles` and `posts`, storing files under `avatars/` and `thumbnails/`, respectively. Check permissions and public access settings if these buckets already exist.

## Authentication

The frontend should sign users up or sign them in through Supabase Auth, then send the access token in the request header:

```http
Authorization: Bearer YOUR_ACCESS_TOKEN
```

The server verifies tokens using `supabase.auth.getUser()`. This repository does not provide signup or login endpoints.

“Auth required” in the tables below means the endpoint uses token verification middleware. Currently, updating or deleting posts and managing categories do not check for an admin role or post ownership. Drafts can also be read without authentication by specifying a status query parameter.

## API

### Server Checks

| Method | Path | Description |
| --- | --- | --- |
| GET | `/` | Returns a message confirming the server is running |
| GET | `/health` | Returns `{"message":"OK"}` without checking the database |
| GET | `/profiles` | Returns static sample data, rather than a real user profile |
| GET | `/test-db` | Tests the database using `SELECT NOW()` |
| POST | `/test-db` | Tests the database and echoes the request body |

### Posts

| Method | Path | Auth required | Description |
| --- | --- | --- | --- |
| GET | `/posts` | No | Lists posts with pagination and filters |
| GET | `/posts/:postId` | No | Returns post details in `data` |
| POST | `/posts` | Yes | Creates a post |
| PUT | `/posts/:postId` | Yes | Updates a post; all required fields must be supplied |
| DELETE | `/posts/:postId` | Yes | Deletes a post |
| POST | `/posts/upload` | Yes | Uploads an image using multipart field `file`, up to 10 MiB |
| GET | `/posts/:postId/like-status` | No | Returns the like count and, when a valid token is provided, the user's like status |
| POST | `/posts/:postId/like` | Yes | Toggles a like on or off |

Query parameters for `GET /posts`:

| Query | Description |
| --- | --- |
| `page` | Requested page; defaults to `1` |
| `limit` | Posts per page; defaults to `6` |
| `category` | Category ID or a case-insensitive partial category name |
| `keyword` | Searches title, description, and content |
| `status` / `status_id` | Defaults to published posts; `draft` or `2` selects drafts; `all` selects every status. `status` takes precedence over `status_id` |

The list response includes `totalPosts`, `totalPages`, `currentPage`, `limit`, `posts`, and `nextPage`. Posts are ordered by descending ID and include the author fields `author_name`, `author_avatar`, and `author`.

To read a draft through `GET /posts/:postId`, specify `status=all`, `status=draft`, or `status=2`. You can use `status_id` instead of `status`.

Request body for creating or updating a post:

```json
{
  "title": "My first post",
  "image": "https://example.com/thumbnail.jpg",
  "category": "Technology",
  "description": "A short description",
  "content": "Post content",
  "status_id": 1
}
```

`title`, `image`, `description`, and `content` must be strings, and `status_id` must be a number. Supply either a string `category` or a numeric `category_id`. If both are provided, `category` takes precedence. New category names are created automatically.

### Categories, Users, Comments, and Activity

| Method | Path | Auth required | Description |
| --- | --- | --- | --- |
| GET | `/categories` | No | Lists categories |
| POST | `/categories` | Yes | Creates a category using `{"name":"Technology"}` |
| PUT | `/categories/:id` | Yes | Updates a category using the `name` field |
| DELETE | `/categories/:id` | Yes | Deletes a category if no posts use it |
| GET | `/users/profile` | Yes | Reads the user's profile or creates one automatically if missing (returns `201` when created) |
| PUT | `/users/profile` | Yes | Updates the profile using `name`, `username`, and `profile_pic` |
| POST | `/users/profile-picture` | Yes | Uploads an image using multipart field `file`, up to 5 MiB |
| GET | `/posts/:postId/comments` | No | Lists comments from newest to oldest |
| POST | `/posts/:postId/comments` | Yes | Creates a comment using `{"comment_text":"My comment"}` |
| GET | `/notifications` | No | Returns up to 15 recent activities; provide an admin token to include likes |

Both upload endpoints return `publicUrl` without updating a profile or post. Save that URL through the corresponding update endpoint. Profile updates require nonempty `name` and `username` values; omitting `profile_pic` saves an empty string.

`GET /notifications` builds its response directly from comments, likes, and posts. Separately, notification helpers insert records into the `notifications` table when a published post or a comment is created. There are currently no endpoints to read notification status or mark records as read in that table. Changing a draft to published through PUT does not call the post notification helper.

## Request Examples

```bash
# Check the server and database
curl http://localhost:4000/health
curl http://localhost:4000/test-db

# Search posts
curl 'http://localhost:4000/posts?page=1&limit=6&keyword=javascript'

# Use an access token obtained from Supabase Auth
export ACCESS_TOKEN='YOUR_ACCESS_TOKEN'
curl http://localhost:4000/users/profile \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Create a post
curl -X POST http://localhost:4000/posts \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Hello","image":"","category":"Technology","description":"First post","content":"Hello world","status_id":1}'

# Upload a post image; replace the path with an actual file
curl -X POST http://localhost:4000/posts/upload \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -F 'file=@/path/to/image.jpg'
```

## Project Structure

```text
.
├── app.js                       # Express, CORS, health checks, and router mounting
├── middlewares/
│   ├── authenticateUser.js       # Supabase access token verification
│   └── validatePostData.js       # Post creation/update field validation
├── routes/
│   ├── categoryRouter.js
│   ├── commentRouter.js
│   ├── notificationRouter.js
│   ├── postRouter.js
│   └── userRouter.js
├── utils/
│   ├── db.js                    # PostgreSQL connection pool
│   ├── notificationHelper.js    # Activity notification inserts
│   └── supabaseClient.js        # Supabase client and admin client
├── package.json
├── package-lock.json
└── vercel.json                  # Routes all paths to app.js through @vercel/node
```

## CORS and Deployment

Allowed origins are defined in `app.js`:

- `https://intuchs-codex.vercel.app`
- `https://blogpost-server-flax.vercel.app`
- `http://localhost:5173` and `http://localhost:3000` when `NODE_ENV` is not `production`

If your frontend uses another domain, update this list in the code. There is currently no environment variable for configuring allowed origins.

For Vercel, import the repository, select a Node.js version that satisfies the dependencies, and configure the environment variables above with `NODE_ENV=production`. The included `vercel.json` configures `@vercel/node` and routes requests to `app.js`. PostgreSQL and Supabase must be accessible from the deployment environment.

## Verification and Current Limitations

- `npm test` is a placeholder that exits with code `1`. There are currently no automated tests, lint scripts, or build scripts.
- Use `/health` to check HTTP availability and `/test-db` to check the database separately. A successful health check does not confirm that Auth, Storage, or the database schema is ready.
- JSON and URL-encoded request bodies are limited to `10mb`. Multipart limits are configured per upload endpoint.
- Most errors return a `message` field. Database test endpoints include additional response fields as defined in `app.js`.
- The Node.js requirement above comes from the installed dependency. The repository was inspected in a Node.js 18 environment; running the application against live services has not been verified.

License declared in `package.json`: ISC
