package furniture.util;

import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

// Giữ số lượng ở dạng số nguyên ngay tại bước đọc JSON.
public class IntegerQuantityDeserializer extends ValueDeserializer<Integer> {
    // Kiểm tra kiểu token trước khi đọc số lượng để tránh chấp nhận số có phần thập phân.
    @Override
    public Integer deserialize(JsonParser parser, DeserializationContext context) throws JacksonException {
        if (!parser.isExpectedNumberIntToken()) {
            return (Integer) context.handleUnexpectedToken(Integer.class, parser);
        }
        return parser.getIntValue();
    }
}
