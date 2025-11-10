import {
  sort_type as sort_type_map,
  search_range as search_range_map,
  publish_time as publish_time_map,
  filter_duration as filter_duration_map,
  MEDIA_TYPE,
} from "./types";

const findDomFromSpanText = (text: string) => {
  const el = Array.from(document.querySelectorAll("span")).find(
    (e) => e.textContent?.trim() === text
  );
  return el;
};

const genFilterText = (data: any) => {
  const arr = [];

  // 处理排序类型
  if (data.sort_type && data.sort_type != 0) {
    const sortItem = sort_type_map.find(
      (item) => item.value === data.sort_type
    );
    if (sortItem) {
      arr.push(sortItem.title);
    }
  }

  // 处理发布时间
  if (data.publish_time && data.publish_time != 0) {
    const publishItem = publish_time_map.find(
      (item) => item.value === data.publish_time
    );
    if (publishItem) {
      arr.push(publishItem.title);
    }
  }

  // 处理时长筛选
  if (data.filter_duration && data.filter_duration != 0) {
    const durationItem = filter_duration_map.find(
      (item) => item.value === data.filter_duration
    );
    if (durationItem) {
      arr.push(durationItem.title);
    }
  }

  // 处理搜索范围
  if (data.search_range && data.search_range != 0) {
    const rangeItem = search_range_map.find(
      (item) => item.value === data.search_range
    );
    if (rangeItem) {
      arr.push(rangeItem.title);
    }
  }

  // 处理媒体类型（这里主要处理视频类型）
  if (data.contentFormat && data.contentFormat != 0) {
    const mediaItem = MEDIA_TYPE.find(
      (item) => item.value === data.contentFormat
    );
    if (mediaItem) {
      arr.push(mediaItem.title);
    }
  }

  return arr;
};

const setDYFilterCondition = async (data: any) => {
  console.log("[DOM Utils] 开始设置筛选条件:", data);

  // 点击筛选按钮
  const searchBtn = findDomFromSpanText("筛选");
  if (!searchBtn) {
    console.log("[DOM Utils] 未找到筛选按钮");
    return;
  }

  console.log("[DOM Utils] 找到筛选按钮，点击");
  searchBtn.click();
  await new Promise((resolve) => setTimeout(resolve, 1000));

  const searchPopover = searchBtn.nextElementSibling as HTMLElement;
  if (!searchPopover) {
    console.log("[DOM Utils] 未找到筛选弹窗");
    return;
  }

  console.log("[DOM Utils] 找到筛选弹窗");

  // 获取需要点击的文本列表
  const targetTextArr = genFilterText(data);
  console.log("[DOM Utils] 需要设置的筛选条件:", targetTextArr);

  // 遍历并点击每个筛选条件
  for (const targetText of targetTextArr) {
    const item = Array.from(searchPopover.querySelectorAll("span")).find(
      (el) => el.textContent?.trim() === targetText
    ) as HTMLElement;

    if (item) {
      console.log(`[DOM Utils] 找到筛选项: ${targetText}，点击`);
      item.click();
      console.log(`[DOM Utils] 已点击筛选项: ${targetText}`);
      // 点击后稍微等待一下
      await new Promise((resolve) => setTimeout(resolve, 3000));
    } else {
      console.log(`[DOM Utils] 未找到筛选项: ${targetText}`);
    }
  }

  // 点击确认按钮（如果有）
  const confirmBtn = Array.from(searchPopover.querySelectorAll("button")).find(
    (el) =>
      el.textContent?.trim() === "确认" || el.textContent?.trim() === "确定"
  ) as HTMLElement;

  if (confirmBtn) {
    console.log("[DOM Utils] 找到确认按钮，点击");
    confirmBtn.click();
    console.log("[DOM Utils] 已点击确认按钮");
  } else {
    console.log("[DOM Utils] 未找到确认按钮");
  }

  console.log("[DOM Utils] 筛选条件设置完成");
};

export { setDYFilterCondition };
