export interface AppState {
  running: boolean;
  keyword: string;
  maxDownloads: number;
  platform: "douyin" | "kuaishou";
  searchType: "search" | "profile";
  sort_type: string;
  publish_time: string;
  filter_duration: string;
  search_range: string;
  contentFormat: string;
  contentVersion: string;
  dailyLimit: number;
  captured: number;
  downloaded: number;
  queue: DownloadTask[];
  seenIds: Record<string, number>;
  profileUrl: string;
}

export interface DownloadTask {
  id: string;
  url: string;
  filename: string;
  title: string;
}

export interface VideoInfo {
  id: string;
  title: string;
  author: string;
  url: string;
  thumbnail: string;
}

export interface Message {
  type:
    | "START_CAPTURE"
    | "STOP_CAPTURE"
    | "UPDATE_STATE"
    | "DOWNLOAD_VIDEO"
    | "PROXY_DOWNLOAD"
    | "GET_STATE"
    | "NETWORK_REQUEST_DETECTED"
    | "NETWORK_REQUEST_COMPLETED";
  data?: any;
}

export const sort_type = [
  {
    title: "综合排序",
    value: "0",
    log_value: "top_all",
  },
  {
    title: "最新发布",
    value: "2",
    log_value: "top_time",
  },
  {
    title: "最多点赞",
    value: "1",
    log_value: "top_likes",
  },
];

export const search_range = [
  {
    title: "不限",
    value: "0",
    log_value: "time_all",
  },
  {
    title: "关注的人",
    value: "3",
  },
  {
    title: "最近看过",
    value: "1",
  },
  {
    title: "最近看过",
    value: "2",
  },
];

export const publish_time = [
  {
    title: "不限",
    value: "0",
    log_value: "time_all",
  },
  {
    title: "一天内",
    value: "1",
    log_value: "within_day",
  },
  {
    title: "一周内",
    value: "7",
    log_value: "within_week",
  },
  {
    title: "半年内",
    value: "180",
    log_value: "within_half_year",
  },
];

export const filter_duration = [
  {
    title: "不限",
    value: "",
    log_value: "不限",
  },
  {
    title: "1分钟以下",
    value: "0-1",
    log_value: "1分钟以下",
  },
  {
    title: "1-5分钟",
    value: "1-5",
    log_value: "1-5分钟",
  },
  {
    title: "5分钟以上",
    value: "5-10000",
    log_value: "5分钟以上",
  },
];

export const MEDIA_TYPE = [
  {
    title: "不限",
    value: "0",
    log_value: "type_all",
  },
  {
    title: "视频",
    value: "1",
    log_value: "video",
  },
  {
    title: "图文",
    value: "2",
    show_dot: 1964793600,
    log_value: "picture",
  },
];
