import { createRouter, createWebHashHistory } from "vue-router";
import { inheritChatReturn } from "./lib/nav.js";
// 所有页面都打包在一起：GitHub Pages 在国内经常很慢，按需下载会让「点了没反应」
import HomeView from "./views/HomeView.vue";
import ChatView from "./views/ChatView.vue";
import GroupView from "./views/GroupView.vue";
import MemoryView from "./views/MemoryView.vue";
import RecordView from "./views/RecordView.vue";
import SettingsView from "./views/SettingsView.vue";
import RoleEditView from "./views/RoleEditView.vue";
import ApiEditView from "./views/ApiEditView.vue";
import DataView from "./views/DataView.vue";
import PetView from "./views/PetView.vue";
import ToolsView from "./views/ToolsView.vue";
import McpEditView from "./views/McpEditView.vue";
import WakeRoleView from "./views/WakeRoleView.vue";


export const router = createRouter({
  history: createWebHashHistory(),
  // 换页回到顶上（返回时回到原来的位置）。也顺便把 iPhone 键盘收起后没复位的那点偏移归零，
  // 不然底部导航会被顶上去一截
  scrollBehavior: (to, from, saved) => saved || { top: 0 },
  routes: [
    { path: "/", component: HomeView, meta: { tab: "home" } },
    { path: "/chats", redirect: "/chat/main" }, // 只有一个 AI：通讯直接就是和 TA 的对话
    { path: "/chat/:roleId/:threadId?", component: ChatView },
    { path: "/group/:groupId?", component: GroupView }, // 群聊：三个人的第三个主聊天（聊天页的群聊模式，见 ChatView 的 group）
    { path: "/bench", component: () => import("./views/BenchView.vue"), meta: { tab: "bench" } }, // 工作台（底栏正中间，珊瑚）：她的笔记本
    { path: "/bench/n/:id", component: () => import("./views/NoteView.vue") },
    { path: "/memory", component: MemoryView, meta: { tab: "memory" } },
    { path: "/record", component: RecordView, meta: { tab: "record" } },
    { path: "/room/:roleId", component: () => import("./views/RoomView.vue") },
    { path: "/mail/:roleId", component: () => import("./views/MailView.vue") },
    { path: "/settings", component: SettingsView, meta: { tab: "settings" } }, // 底栏最后一个（海星）
    { path: "/settings/role/:id", component: RoleEditView },
    { path: "/settings/api/:id", component: ApiEditView },
    { path: "/settings/backup", redirect: "/settings/data" },
    { path: "/settings/data", component: DataView },
    { path: "/settings/pet", component: PetView },
    { path: "/settings/repos", component: () => import("./views/ReposView.vue") },
    { path: "/settings/sync", redirect: "/settings/data" },
    { path: "/meanwhile", redirect: "/record" }, // Meanwhile 搬进了 Record 页；推送、旧链接还指着这里
    { path: "/letters", component: () => import("./views/LettersView.vue") },
    { path: "/share/:threadId/:msgId", component: () => import("./views/ShareView.vue") }, // 分享的聊天记录卡片点开
    { path: "/books", component: () => import("./views/BooksView.vue") },
    { path: "/books/talk/:id", component: () => import("./views/ReadTalkView.vue") },
    { path: "/garden/:roleId/:room", component: () => import("./views/GardenRoomView.vue") }, // 小世界里花园的一间房（逛 / 玩 / 雾潮群岛）
    { path: "/read/:id", component: () => import("./views/ReaderView.vue") },
    { path: "/write", component: () => import("./views/WriteView.vue") },
    { path: "/write/desk", component: () => import("./views/DeskPreviewView.vue") }, // 像素书桌：还在做，先这样看看
    { path: "/write/:id", component: () => import("./views/WriteProjectView.vue") },
    { path: "/settings/media", component: () => import("./views/MediaView.vue") },
    { path: "/settings/stickers", component: () => import("./views/StickersView.vue") },
    { path: "/settings/billing", redirect: "/settings/apis" },
    { path: "/settings/apis", component: () => import("./views/BillingView.vue") },
    { path: "/settings/tools", component: ToolsView },
    { path: "/settings/musi", component: () => import("./views/MusiBridgeView.vue") },
    { path: "/settings/mcp/:id", component: McpEditView },
    { path: "/settings/wake", redirect: "/settings/wake/main" },
    { path: "/settings/wake/:id", component: WakeRoleView },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});

router.beforeEach((to,from)=>inheritChatReturn(to,from)||undefined);
