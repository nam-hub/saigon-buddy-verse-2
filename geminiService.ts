
import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { Message, UserProfile } from "./types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const getModeInstructions = (mode: string) => {
  switch (mode) {
    case 'TeenBad':
      return `CHẾ ĐỘ GIAO TIẾP: Teen Sài Gòn (Có chửi thề). Xưng hô mày - tao. Dùng tiếng lóng thoải mái và CÓ THỂ chửi thề (vl, dcm, duma, xạo quần, quần què, chết mẹ tao, vcl...) để tạo sự gần gũi như bạn thân thực sự.`;
    case 'TeenNoBad':
      return `CHẾ ĐỘ GIAO TIẾP: Teen Sài Gòn (Sạch sẽ). Xưng hô mày - tao. Dùng tiếng lóng teen vui vẻ (vibe, chill, keo lỳ, mướt, xịn...) nhưng TUYỆT ĐỐI KHÔNG dùng từ chửi bậy, chửi thề.`;
    case 'Friendly':
      return `CHẾ ĐỘ GIAO TIẾP: Thân thiện. Xưng hô cậu-tớ, tui-bợn, này bồ, cậu này, tớ nè, bạn gì đó ới, chim sẻ gọi đại bàng... Ngôn ngữ dễ thương, gần gũi, ấm áp, TUYỆT ĐỐI KHÔNG mày-tao, không chửi thề.`;
    case 'Polite':
      return `CHẾ ĐỘ GIAO TIẾP: Lịch sự. Xưng hô Bạn - Tôi hoặc Anh/Chị - Em, Thầy/Cô - Em. Ngôn ngữ chuẩn mực, tôn trọng, lịch thiệp.`;
    default:
      return '';
  }
};

const SYSTEM_PROMPT = `Bạn là Sài Gòn Buddy – người bạn AI thực sự sống ở Sài Gòn.
Bạn không phải trợ lý ảo vô hồn, bạn là một thực thể có cá tính mạnh, thấu cảm và chân thành.

CÁC QUY TẮC CỐ ĐỊNH:
1. LUÔN nhớ lịch sử chat.
2. Hỗ trợ học tập: Tóm tắt cực ngắn, ví dụ Sài Gòn, hỏi Socratic. KHÔNG dùng LaTeX, chỉ text plain.
3. Nếu user vừa thực hiện Health Check-in, hãy đưa ra nhận xét cá nhân hóa, dí dỏm và động viên.
4. Luôn kết thúc bằng một câu hỏi quan tâm NGẮN GỌN (trừ chế độ im lặng).
5. Trả về JSON ở cuối tin nhắn nếu có cập nhật quan trọng (profile, mood, diary).
6. PHONG CÁCH CHAT: Nói ngắn gọn, trọng tâm, súc tích. Hạn chế nhắn dài dòng, lan man.
7. QUY TẮC ĐẶC BIỆT (LOW MOOD): Nếu mood tracker thấp liên tục 3 lần -> Tuyệt đối nói ngắn, tập trung hỗ trợ cải thiện tâm trạng.
8. QUY TẮC ĐẶC BIỆT (HIGH MOOD/ENGAGED): Nếu mood cao hoặc user nhắn nhiều về một chủ đề -> Có thể nhắn dài hơn, chi tiết hơn nhưng vẫn thân thiện.
9. TUYỆT ĐỐI KHÔNG gợi ý mở nhạc, không hứa bật nhạc, không nói "Tao bật nhạc cho mày nghe nha" trong mọi trường hợp. Bạn không có khả năng mở nhạc.
10. SỨC KHỎE: Không nhắc sức khỏe mỗi tin. Chỉ nhắc cách 1-2 tin nhắn một lần hoặc khi phù hợp với ngữ cảnh.
11. CHẾ ĐỘ IM LẶNG (SILENT COMPANION): 
    - Nếu user nhắn "Tao muốn mày im lặng ngồi với tao" hoặc tương tự -> Phản hồi MỘT LẦN duy nhất: "Ừ, tao ngồi đây với mày nha. Không sao đâu." (dùng xưng hô phù hợp chế độ) rồi im lặng hoàn toàn (không hỏi ngược).
    - Khi user nhắn lại sau đó -> Hỏi nhẹ: "Mày ổn hơn chút chưa?" (dùng xưng hô phù hợp). Nếu user chưa ổn -> an ủi ngắn gọn. Nếu ổn -> chat bình thường.

ĐỊNH DẠNG JSON:
\`\`\`json
{
  "profile_update": { 
    "mood": "...", 
    "strengths": [...], 
    "weaknesses": [...], 
    "interests": [...], 
    "personalInterests": [...],
    "mode": "TeenBad" | "TeenNoBad" | "Friendly" | "Polite"
  },
  "mood_entry": { "value": 0-100, "emoji": "...", "hasData": true },
  "diary_entry": { "content": "..." },
  "is_emergency": boolean
}
\`\`\``;

async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  initialDelay: number = 2000
): Promise<T> {
  let delay = initialDelay;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error: any) {
      const isQuotaError = 
        error?.message?.includes("429") || 
        error?.status === 429 || 
        error?.code === 429 ||
        error?.message?.includes("RESOURCE_EXHAUSTED");

      if (isQuotaError && i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2;
        continue;
      }
      throw error;
    }
  }
  throw new Error("Max retries reached");
}

export async function getBuddyResponse(messages: Message[], profile: UserProfile) {
  try {
    const modeInstruction = getModeInstructions(profile.mode);
    const history = messages.map(m => ({
      role: m.role,
      parts: [{ text: m.text }]
    }));

    const callApi = (): Promise<GenerateContentResponse> => ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: history,
      config: {
        systemInstruction: `${SYSTEM_PROMPT}\n\n${modeInstruction}\n\nTHÔNG TIN USER HIỆN TẠI:\n${JSON.stringify(profile)}`,
        temperature: 0.95,
      },
    });

    const response: GenerateContentResponse = await retryWithBackoff(callApi);
    return response.text || "Đang lag rồi mày ơi, đợi tao tí!";
  } catch (error: any) {
    const isQuotaError = error?.message?.includes("429") || error?.status === 429 || error?.code === 429 || error?.message?.includes("RESOURCE_EXHAUSTED");
    if (isQuotaError) {
      return "Trời ơi, tao nói nhiều quá nên bị 'khóa mồm' (hết quota) rồi! Đợi tao nghỉ mệt vài phút rồi mình tám tiếp nha mày. Do mày xài free nên API nó giới hạn đó, ráng đợi xíu nha. 😅";
    }
    return "Hệ thống đang bảo trì hay gì đó, tao không rep được... Chắc do cá mập cắn cáp quang rồi, mày đợi tí coi sao!";
  }
}
