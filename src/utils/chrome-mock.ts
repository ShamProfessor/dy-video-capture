// Chrome API 模拟，用于开发环境
export const chromeMock = {
  storage: {
    local: {
      get: async (key: string) => {
        const value = localStorage.getItem(key);
        return value ? { [key]: JSON.parse(value) } : {};
      },
      set: async (data: Record<string, any>) => {
        Object.entries(data).forEach(([key, value]) => {
          localStorage.setItem(key, JSON.stringify(value));
        });
      },
    },
  },
  tabs: {
    query: async () => [{ id: 1, url: "http://localhost:5173" }],
    sendMessage: async (tabId: number, message: any) => {
      console.log("Mock sendMessage:", tabId, message);
    },
  },
  runtime: {
    onMessage: {
      addListener: (callback: Function) => {
        console.log("Mock onMessage listener added");
      },
    },
    sendMessage: async (message: any) => {
      console.log("Mock runtime sendMessage:", message);
    },
  },
};

// 在开发环境中注入模拟的chrome对象
if (typeof window !== "undefined" && !window.chrome) {
  (window as any).chrome = chromeMock;
}
