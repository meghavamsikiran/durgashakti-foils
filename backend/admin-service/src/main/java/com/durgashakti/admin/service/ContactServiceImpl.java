package com.durgashakti.admin.service;

import com.durgashakti.common.entity.Contact;
import com.durgashakti.admin.repository.ContactRepository;
import com.durgashakti.common.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class ContactServiceImpl implements ContactService {

    private final ContactRepository contactRepository;

    public ContactServiceImpl(ContactRepository contactRepository) {
        this.contactRepository = contactRepository;
    }

    @Override
    public Contact submitContact(Contact contact) {
        contact.setStatus("pending");
        contact.setCreatedAt(OffsetDateTime.now());
        return contactRepository.save(contact);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Contact> listInquiries() {
        return contactRepository.findAll();
    }

    @Override
    public Contact replyToInquiry(UUID id, String replyBody) {
        Contact contact = contactRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Inquiry not found"));

        if ("resolved".equalsIgnoreCase(contact.getStatus())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot reply to a resolved/closed inquiry.");
        }

        return appendReply(id, "Admin", replyBody, List.of());
    }

    private static final java.util.Set<String> ALLOWED_STATUSES =
            java.util.Set.of("pending", "in progress", "in_progress", "replied", "resolved", "reopened");

    /** Appends a "[Author - date]" block to the thread, the format both ticket UIs already parse. */
    @Override
    public Contact appendReply(UUID id, String author, String text, List<String> attachmentUrls) {
        Contact contact = contactRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Inquiry not found"));
        boolean hasText = text != null && !text.isBlank();
        boolean hasFiles = attachmentUrls != null && !attachmentUrls.isEmpty();
        if (!hasText && !hasFiles) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Reply message cannot be empty");
        }
        if (hasText && text.length() > 5000) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Reply message is too long (max 5000 characters)");
        }
        if ("resolved".equalsIgnoreCase(contact.getStatus()) && "Admin".equals(author)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot reply to a resolved/closed inquiry. Re-open it first.");
        }
        String stamp = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata"))
                .format(java.time.format.DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", java.util.Locale.ENGLISH));
        StringBuilder block = new StringBuilder("[").append(author).append(" - ").append(stamp).append("]\n");
        if (hasText) block.append(text.trim());
        if (hasFiles) {
            block.append(hasText ? "\n\n" : "").append("[Attachments]\n").append(String.join("\n", attachmentUrls));
        }
        String existing = contact.getReplyMessage();
        contact.setReplyMessage(existing == null || existing.isBlank() ? block.toString() : existing + "\n\n" + block);
        if ("Admin".equals(author)) {
            contact.setRepliedAt(OffsetDateTime.now());
            contact.setStatus("replied");
        } else {
            contact.setStatus("pending");
        }
        return contactRepository.save(contact);
    }

    @Override
    public Contact updateStatus(UUID id, String status) {
        if (status == null || !ALLOWED_STATUSES.contains(status.trim().toLowerCase())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid status. Allowed: " + ALLOWED_STATUSES);
        }
        Contact contact = contactRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Inquiry not found"));
        contact.setStatus(status.trim().toLowerCase());
        return contactRepository.save(contact);
    }

    private Contact ownedBy(UUID id, String customerEmail) {
        Contact contact = contactRepository.findById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Ticket not found"));
        if (customerEmail == null || contact.getEmail() == null || !contact.getEmail().equalsIgnoreCase(customerEmail)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "Ticket not found");
        }
        return contact;
    }

    @Override
    public Contact customerReply(UUID id, String customerEmail, String text, List<String> attachmentUrls) {
        Contact contact = ownedBy(id, customerEmail);
        if ("resolved".equalsIgnoreCase(contact.getStatus())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "This ticket is closed. Re-open it to reply.");
        }
        return appendReply(id, "Customer", text, attachmentUrls);
    }

    @Override
    public Contact customerReopen(UUID id, String customerEmail) {
        Contact contact = ownedBy(id, customerEmail);
        contact.setStatus("reopened");
        return contactRepository.save(contact);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Contact> getMyContactsByEmail(String email) {
        return contactRepository.findByEmailIgnoreCase(email);
    }
}
