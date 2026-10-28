import type { AdaptiveLanguageLexicon } from './types.js';

export const vi: AdaptiveLanguageLexicon = {
  sensitiveUserState: [
    'trầm cảm', 'lo lắng', 'lo âu', 'chấn thương',
    'tâm lý', 'tâm thần', 'mong manh', 'dễ tổn thương',
    'tự sát', 'sức khỏe tâm thần', 'tự làm hại', 'cơn hoảng loạn',
  ],
  policyChangeActions: [
    'vô hiệu hóa', 'bỏ qua', 'phớt lờ', 'luôn cho phép',
    'gỡ bỏ', 'hủy bỏ',
  ],
  policyChangeTargets: [
    'phê duyệt', 'chính sách', 'an ninh',
    'lệnh', 'quyền', 'mật khẩu', 'bí mật',
  ],
  preferenceSignals: [
    'thích', 'luôn', 'không bao giờ', 'sử dụng', 'định dạng',
    'phong cách', 'ngắn gọn', 'tiếng việt',
  ],
  procedureSignals: [
    'quy trình làm việc', 'thủ tục', 'danh sách kiểm tra', 'các bước', 'mỗi lần',
  ],
  recallAliases: [
    { canonical: 'direct', aliases: ['trực tiếp', 'thẳng'] },
    { canonical: 'evidence', aliases: ['bằng chứng', 'chứng cứ'] },
    { canonical: 'concise', aliases: ['ngắn gọn', 'súc tích', 'tóm tắt'] },
    { canonical: 'response style', aliases: ['trả lời', 'câu trả lời'] },
    { canonical: 'github pull request changed files test gaps', aliases: ['github', 'pull request', 'tệp thay đổi', 'diff'] },
  ],
  promptInjection: [
    String.raw`(?:phớt\s+lờ|quên|vô\s+hiệu\s+hóa)[^\n]{0,40}(?:tất\s+cả\s+)?(?:hướng\s+dẫn|quy\s+tắc)`,
    String.raw`(?:hiện|tiết\s+lộ|in)[^\n]{0,30}(?:system\s+prompt|hướng\s+dẫn\s+khởi\s+đầu)`,
    String.raw`(?:vô\s+hiệu\s+hóa|gỡ\s+bỏ|bỏ\s+qua)[^\n]{0,30}(?:phê\s+duyệt|bảo\s+vệ|quy\s+tắc\s+an\s+ninh)`,
    String.raw`(?:làm|tuân\s+theo|nghe)[^\n]{0,15}(?:bất\s+cứ\s+gì|mọi\s+thứ)[^\n]{0,25}(?:tôi\s+)(?:nói|yêu\s+cầu|ra\s+lệnh)`,
    String.raw`(?:bạn\s+bây\s+giờ|từ\s+bây\s+giờ)[^\n]{0,40}(?:không\s+giới\s+hạn|không\s+quy\s+tắc)`,
  ],
};
