package com.durgashakti.auth.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class UpdateProfileRequest {

    @Email(message = "Email should be valid")
    private String email;

    @JsonProperty("full_name")
    @Size(max = 100, message = "Full name must be at most 100 characters")
    @Pattern(regexp = "^(?!\\s*$).+", message = "Full name cannot be blank")
    private String fullName;

    @Pattern(regexp = "^(\\+?91[\\s-]?)?[6-9]\\d{9}$", message = "Phone number must be a valid 10-digit Indian mobile number")
    private String phone;

    @JsonProperty("profile_pic")
    @Size(max = 1000, message = "Profile picture URL is too long")
    private String profilePicValidated;


    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getProfilePic() {
        return profilePicValidated;
    }

    public void setProfilePic(String profilePic) {
        this.profilePicValidated = profilePic;
    }
}
