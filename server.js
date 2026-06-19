const express = require("express");
const cors = require("cors");
const multer = require("multer");
const { MongoClient, ObjectId } = require("mongodb");
const path = require("path");

const app = express();
const upload = multer();
const PORT = process.env.PORT || 3000;

const ADMIN_ID = "admin";
const ADMIN_PW = "fnzktmqkqh";

const MONGO_URL = process.env.MONGO_URL;
const DB_NAME = "miniGameHub";

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

let gamesCollection;
let usersCollection;

async function connectDB() {
  if (!MONGO_URL) {
    throw new Error("MONGO_URL is missing. Please set it in your environment variables.");
  }

  const client = new MongoClient(MONGO_URL);
  await client.connect();
  const db = client.db(DB_NAME);
  gamesCollection = db.collection("games");
  usersCollection = db.collection("users");
  console.log("MongoDB connected");
}

function isValidGameId(id) {
  return ObjectId.isValid(id);
}

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.post("/api/signup", async (req, res) => {
  try {
    const { id, pw } = req.body;

    if (!id || !pw) {
      return res.status(400).json({ message: "아이디와 비밀번호가 필요합니다." });
    }

    if (id === ADMIN_ID) {
      return res.status(400).json({ message: "admin은 사용할 수 없는 아이디입니다." });
    }

    const existingUser = await usersCollection.findOne({ id });
    if (existingUser) {
      return res.status(409).json({ message: "이미 사용 중인 아이디입니다." });
    }

    await usersCollection.insertOne({
      id,
      pw,
      createdAt: new Date()
    });

    res.json({ message: "회원가입 완료" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "회원가입 중 오류가 발생했습니다." });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { id, pw } = req.body;

    if (!id || !pw) {
      return res.status(400).json({ message: "아이디와 비밀번호가 필요합니다." });
    }

    if (id === ADMIN_ID && pw === ADMIN_PW) {
      return res.json({ userId: "admin" });
    }

    const user = await usersCollection.findOne({ id, pw });
    if (!user) {
      return res.status(401).json({ message: "회원가입된 계정이 아니거나 비밀번호가 틀렸습니다." });
    }

    res.json({ userId: id });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "로그인 중 오류가 발생했습니다." });
  }
});

app.post("/api/games", upload.single("gameFile"), async (req, res) => {
  try {
    const { title, description, uploader } = req.body;

    if (!req.file || !title || !description || !uploader) {
      return res.status(400).json({ message: "필수 정보가 부족합니다." });
    }

    if (!req.file.originalname.endsWith(".html")) {
      return res.status(400).json({ message: "HTML 파일만 업로드할 수 있습니다." });
    }

    const html = req.file.buffer.toString("utf-8");

    const result = await gamesCollection.insertOne({
      title,
      description,
      uploader,
      fileName: req.file.originalname,
      html,
      status: "pending",
      playCount: 0,
      createdAt: new Date()
    });

    res.json({ message: "업로드 완료", id: result.insertedId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "게임 업로드 중 오류가 발생했습니다." });
  }
});

app.get("/api/games/popular", async (req, res) => {
  try {
    const games = await gamesCollection
      .find({ status: "approved" })
      .project({ html: 0 })
      .sort({ playCount: -1, createdAt: -1 })
      .limit(3)
      .toArray();

    res.json(games);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "인기 게임을 불러오는 중 오류가 발생했습니다." });
  }
});

app.get("/api/games", async (req, res) => {
  try {
    const status = req.query.status || "approved";
    const search = req.query.search || "";
    const filter = { status };

    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
        { uploader: { $regex: search, $options: "i" } }
      ];
    }

    const games = await gamesCollection
      .find(filter)
      .project({ html: 0 })
      .sort({ createdAt: -1 })
      .toArray();

    res.json(games);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "게임 목록을 불러오는 중 오류가 발생했습니다." });
  }
});

app.get("/api/games/:id", async (req, res) => {
  try {
    if (!isValidGameId(req.params.id)) {
      return res.status(400).json({ message: "잘못된 게임 ID입니다." });
    }

    const game = await gamesCollection.findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!game) {
      return res.status(404).json({ message: "게임을 찾을 수 없습니다." });
    }

    res.json(game);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "게임을 불러오는 중 오류가 발생했습니다." });
  }
});

app.patch("/api/games/:id/play", async (req, res) => {
  try {
    if (!isValidGameId(req.params.id)) {
      return res.status(400).json({ message: "잘못된 게임 ID입니다." });
    }

    await gamesCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $inc: { playCount: 1 } }
    );

    const game = await gamesCollection.findOne({
      _id: new ObjectId(req.params.id)
    });

    if (!game) {
      return res.status(404).json({ message: "게임을 찾을 수 없습니다." });
    }

    res.json(game);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "게임 실행 중 오류가 발생했습니다." });
  }
});

app.patch("/api/games/:id/approve", async (req, res) => {
  try {
    if (!isValidGameId(req.params.id)) {
      return res.status(400).json({ message: "잘못된 게임 ID입니다." });
    }

    await gamesCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { status: "approved" } }
    );

    res.json({ message: "승인 완료" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "승인 중 오류가 발생했습니다." });
  }
});

app.delete("/api/games/:id", async (req, res) => {
  try {
    if (!isValidGameId(req.params.id)) {
      return res.status(400).json({ message: "잘못된 게임 ID입니다." });
    }

    await gamesCollection.deleteOne({
      _id: new ObjectId(req.params.id)
    });

    res.json({ message: "삭제 완료" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "삭제 중 오류가 발생했습니다." });
  }
});

connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running: http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
  });