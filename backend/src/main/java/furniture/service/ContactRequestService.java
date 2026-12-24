package furniture.service;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import furniture.model.admin.AdminIdentity;
import furniture.model.contact.ContactRequestDto;
import furniture.model.contact.CreateContactRequest;
import furniture.model.contact.UpdateContactRequest;
import furniture.repository.ContactRequestRepository;

// Kiểm tra dữ liệu và xử lý nghiệp vụ yêu cầu liên hệ từ khách hàng.
@Service
public class ContactRequestService {

    private static final Set<String> VALID_STATUSES = Set.of("PENDING", "IN_PROGRESS", "RESOLVED");
    private final ContactRequestRepository repository;

    public ContactRequestService(ContactRequestRepository repository) {
        this.repository = repository;
    }

    // Kiểm tra thông tin đầu vào và lưu yêu cầu liên hệ của khách.
    @Transactional
    public ContactRequestDto submitContact(CreateContactRequest req, AdminIdentity authenticatedUser) {
        if (req == null) {
            throw new IllegalArgumentException("Thiếu thông tin liên hệ.");
        }
        String fullName = requiredText(req.fullName(), 150, "họ và tên");
        String phone = requiredText(req.phone(), 20, "số điện thoại").replaceAll("\\s+", "");
        if (!phone.matches("(0|\\+84)\\d{8,10}")) {
            throw new IllegalArgumentException("Số điện thoại không hợp lệ (VD: 0912345678).");
        }
        String email = req.email() == null ? "" : req.email().trim();
        if (!email.isEmpty()) {
            if (email.length() > 150 || !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")) {
                throw new IllegalArgumentException("Định dạng email không hợp lệ.");
            }
        }
        String message = requiredText(req.message(), 2000, "nội dung cần liên hệ");

        Long customerId = (authenticatedUser != null && "CUSTOMER".equals(authenticatedUser.role()))
                ? authenticatedUser.customerId()
                : null;
        Long id = repository.insert(customerId, fullName, email.isEmpty() ? null : email, phone, message);
        if (id == null) {
            throw new IllegalStateException("Không thể lưu yêu cầu liên hệ vào cơ sở dữ liệu.");
        }
        return repository.findById(id);
    }

    // Lấy danh sách yêu cầu liên hệ cho quản trị viên.
    public List<ContactRequestDto> getContacts(String status, String search, int limit, Map<String, String> adv) {
        if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)
                && !VALID_STATUSES.contains(status.trim().toUpperCase())) {
            throw new IllegalArgumentException("Trạng thái lọc không hợp lệ: " + status);
        }
        return repository.findAll(status, search, limit, adv);
    }

    // Lấy danh sách yêu cầu liên hệ của riêng một khách hàng.
    public List<ContactRequestDto> getCustomerContacts(Long customerId) {
        if (customerId == null || customerId <= 0) {
            return List.of();
        }
        return repository.findByCustomerId(customerId);
    }

    // Thống kê số lượng yêu cầu theo trạng thái.
    public Map<String, Long> getCounts() {
        return repository.countByStatus();
    }

    // Xem chi tiết một yêu cầu liên hệ theo ID.
    public ContactRequestDto getById(Long id) {
        ContactRequestDto dto = repository.findById(id);
        if (dto == null) {
            throw new IllegalArgumentException("Không tìm thấy yêu cầu liên hệ #" + id);
        }
        return dto;
    }

    // Quản trị viên cập nhật trạng thái và ghi chú xử lý yêu cầu liên hệ.
    @Transactional
    public ContactRequestDto updateContact(Long id, UpdateContactRequest req, Long adminUserId) {
        if (req == null || req.status() == null || req.status().isBlank()) {
            throw new IllegalArgumentException("Vui lòng chọn trạng thái xử lý.");
        }
        String normalizedStatus = req.status().trim().toUpperCase();
        if (!VALID_STATUSES.contains(normalizedStatus)) {
            throw new IllegalArgumentException("Trạng thái xử lý không hợp lệ: " + req.status());
        }
        String note = req.adminNote() == null ? null : req.adminNote().trim();
        if (note != null && note.length() > 2000) {
            throw new IllegalArgumentException("Ghi chú xử lý không được vượt quá 2000 ký tự.");
        }
        if (repository.findById(id) == null) {
            throw new IllegalArgumentException("Không tìm thấy yêu cầu liên hệ #" + id);
        }
        repository.updateStatusAndNote(id, normalizedStatus, (note == null || note.isEmpty()) ? null : note, adminUserId);
        return repository.findById(id);
    }

    private static String requiredText(String value, int maxLength, String label) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("Vui lòng nhập " + label + ".");
        }
        String trimmed = value.trim();
        if (trimmed.length() > maxLength) {
            throw new IllegalArgumentException("Trường " + label + " không được vượt quá " + maxLength + " ký tự.");
        }
        return trimmed;
    }
}
