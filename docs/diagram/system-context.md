# System context and components

Used by [system-overview](../architecture/system-overview.md). Shows the POC as deployed on the VPS: one Node process behind Caddy, with the Claude Code CLI spawned as a child process on the same host.

```mermaid
flowchart LR
    admin([Admin browser])

    subgraph vps[VPS - single host]
        caddy[Caddy reverse proxy<br/>HTTPS, public :443]
        subgraph node[Node process - systemd, app OS user, 127.0.0.1]
            ui[TanStack Start<br/>routes + React UI]
            guard[Auth middleware<br/>session cookie, rate limit]
            sf[Server functions<br/>posts, publish, health]
            lifecycle[Post lifecycle guard<br/>transitionPost]
            queue[In-memory FIFO queue<br/>1 CLI process at a time]
            runner[Agent runner<br/>cli or fake]
            fb[Facebook Graph client<br/>graph or fake]
        end
        cli[Claude Code CLI<br/>claude -p, subscription login]
    end

    neon[(Neon Postgres<br/>posts table)]
    claude[Claude service<br/>subscription]
    graph[Facebook Graph API<br/>Page feed]

    admin -->|HTTPS| caddy --> ui
    ui --> guard --> sf
    sf --> lifecycle --> neon
    sf --> queue --> runner -->|spawn, no shell,<br/>no tools, allowlisted env| cli --> claude
    sf --> fb -->|Page token| graph
```

```mermaid
sequenceDiagram
    actor A as Admin
    participant S as Server functions
    participant DB as Neon
    participant Q as Queue + runner
    participant C as Claude CLI
    participant FB as Graph API

    A->>S: createPostFromTopic(topic)
    S->>DB: insert post (generating)
    S-->>A: redirect /posts/<id>
    S->>Q: enqueue(post id)
    loop every 3 s
        A->>S: getPost(id)
    end
    Q->>C: claude -p (prompt via stdin)
    C-->>Q: JSON result
    Q->>DB: content, status = draft
    A->>S: updatePostContent(id, text, expectedUpdatedAt)
    A->>S: publishPost(id) after confirm
    S->>DB: draft -> publishing (conditional update)
    S->>FB: POST /<page-id>/feed
    FB-->>S: post id
    S->>DB: published, permalink, published_at
```
