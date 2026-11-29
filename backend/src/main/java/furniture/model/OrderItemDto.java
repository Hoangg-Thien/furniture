package furniture.model;

import java.math.BigDecimal;
import tools.jackson.databind.annotation.JsonDeserialize;
import furniture.util.IntegerQuantityDeserializer;

// Mã sản phẩm, số lượng và đơn giá dùng trong luồng checkout.
public record OrderItemDto(
        Long productId,
        @JsonDeserialize(using = IntegerQuantityDeserializer.class) Integer quantity,
        BigDecimal unitPrice) {
}

